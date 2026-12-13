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

export async function resumeOrder({ db, actor, id }: OrderRequest) {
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

        if (order.status !== "postponed") {
            throw new HttpError(409, "Invalid order status");

        }

        const [active] = await tx
            .select({ id: assignmentsTable.id })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    isNull(assignmentsTable.ended_at),
                ),
            )
            .limit(1);

        if (active) {
            throw new HttpError(409, "Active assignment exists");

        }

        const [changed] = await tx
            .update(ordersTable)
            .set({ status: "new", updated_at: new Date() })
            .where(eq(ordersTable.id, order.id))
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "order.resumed",
                entity_type: "order",
                entity_id: order.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return changed;

    });

}
