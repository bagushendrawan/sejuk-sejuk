import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    auditLogs as auditLogsTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import { and, eq, getTableColumns, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function getOrderTimeline({ db, actor, id }: OrderRequest) {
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

        if (actor.role === "technician") {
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
        }

        const logs = await tx
            .select({
                action: auditLogsTable.action,
                created_at: auditLogsTable.created_at,
                actor_id: auditLogsTable.actor_id,
            })
            .from(auditLogsTable)
            .where(
                and(
                    eq(auditLogsTable.order_id, order.id),
                    eq(auditLogsTable.company_id, actor.company_id),
                ),
            )
            .orderBy(auditLogsTable.created_at);

        return {
            events: logs.map((row) => ({
                type: row.action,
                at: row.created_at,
                actor: row.actor_id,
                summary: row.action,
            })),
        };

    });

}
