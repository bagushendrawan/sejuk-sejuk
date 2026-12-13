import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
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

export async function departToLocation({ db, actor, id }: OrderRequest) {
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

        const [visibleAssignment] = await tx
            .select({ id: assignmentsTable.id })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, id),
                    eq(assignmentsTable.technician_id, actor.id),
                ),
            );

        if (!visibleAssignment) {
            throw new HttpError(404, "Resource not found");

        }

        if (order.status !== "assigned") {
            throw new HttpError(409, "Invalid order status");

        }

        const [active] = await tx
            .select({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
            })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    isNull(assignmentsTable.ended_at),
                ),
            )
            .orderBy(desc(assignmentsTable.assigned_at))
            .limit(1);

        if (!active) {
            throw new HttpError(409, "No active assignment");

        }
        if (active.technician_id !== actor.id) {
            throw new HttpError(403, "Forbidden");

        }

        if (order.current_version_id !== active.accepted_version_id) {
            throw new HttpError(409, "Order version changed");

        }

        if (!active.acknowledged_at) {
            throw new HttpError(409, "Acknowledge first");

        }
        if (active.departed_at) {
            return active;

        }
        const [changed] = await tx
            .update(assignmentsTable)
            .set({ departed_at: new Date() })
            .where(eq(assignmentsTable.id, active.id))
            .returning({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "assignment.departed",
                entity_type: "assignment",
                entity_id: active.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return changed;

    });

}
