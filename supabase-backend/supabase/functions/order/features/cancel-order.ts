import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { reasonSchema } from "../schemas.ts";
import {
    assignments as assignmentsTable,
    orders as ordersTable,
    reports as reportsTable,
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

export async function cancelOrder({ db, actor, input, id }: OrderRequest) {
    parseRequest(identifierSchema, id);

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

        if (!["new", "assigned", "postponed"].includes(order.status)) {
            throw new HttpError(409, "Invalid order status");

        }

        const reason = parseRequest(reasonSchema, input.reason);

        const [report] = await tx
            .select({ id: reportsTable.id })
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .limit(1);

        if (report) {
            throw new HttpError(409, "Report exists");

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
            .set({ status: "cancelled", updated_at: new Date() })
            .where(eq(ordersTable.id, order.id))
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "order.cancelled",
                entity_type: "order",
                entity_id: order.id,
                order_id: order.id,
                metadata: { reason },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return changed;

    });

}
