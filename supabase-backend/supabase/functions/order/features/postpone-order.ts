import { postponeOrderInput, scheduleSchema } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import {
    and,
    desc,
    eq,
    getTableColumns,
    inArray,
    isNull,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function postponeOrder({ db, actor, input, id }: OrderRequest) {
    parseRequest(identifierSchema, id);

    const request = parseRequest(postponeOrderInput, input);

    return db.transaction(async (tx) => {
        const [order] = await tx
            .select({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(ordersTable)
            .where(
                and(
                    eq(ordersTable.id, id),
                    inArray(
                        ordersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!order) {
            throw new HttpError(404, "Resource not found");

        }

        if (!["new", "assigned"].includes(order.status)) {
            throw new HttpError(409, "Invalid order status");

        }
        if (order.current_version_id !== input.expected_version_id) {
            throw new HttpError(409, "Order version changed");

        }

        const { scheduled_at, due_at, reason } = request;

        const [currentVersion] = await tx
            .select()
            .from(orderVersionsTable)
            .where(eq(orderVersionsTable.id, order.current_version_id));

        if (!currentVersion) {
            throw new HttpError(404, "Resource not found");

        }

        const {
            id: _,
            created_at: _created,
            ...previousVersion
        } = currentVersion;

        const version = {
            ...previousVersion,
            scheduled_at,
            due_at: due_at === undefined ? previousVersion.due_at : due_at,
        };

        parseRequest(scheduleSchema, version);

        const [next] = await tx
            .insert(orderVersionsTable)
            .values({
                ...version,
                version: currentVersion.version + 1,
                change_reason: reason,
                created_by: actor.id,
            })
            .returning();

        if (!next) {
            throw new HttpError(404, "Resource not found");

        }

        const [active] = await tx
            .select()
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    isNull(assignmentsTable.ended_at),
                ),
            )
            .orderBy(desc(assignmentsTable.assigned_at))
            .limit(1);

        if (active) {
            const [ended] = await tx
                .update(assignmentsTable)
                .set({
                    status: "cancelled",
                    ended_at: new Date(),
                    end_reason: reason,
                })
                .where(eq(assignmentsTable.id, active.id))
                .returning({
                    ...getTableColumns(assignmentsTable),
                    order_version_id: assignmentsTable.assigned_version_id,
                });

            if (!ended) {
                throw new HttpError(404, "Resource not found");

            }
        }

        const [changed] = await tx
            .update(ordersTable)
            .set({
                status: "postponed",
                current_version_id: next.id,
                updated_at: new Date(),
            })
            .where(eq(ordersTable.id, order.id))
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "order.postponed",
                entity_type: "order",
                entity_id: order.id,
                order_id: order.id,
                metadata: { reason },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return { order: changed, version: next };

    });

}
