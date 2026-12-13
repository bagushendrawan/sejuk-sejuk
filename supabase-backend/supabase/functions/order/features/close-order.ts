import {
    managerReviews as managerReviewsTable,
    orders as ordersTable,
    payments as paymentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import {
    and,
    desc,
    eq,
    getTableColumns,
    inArray,
    sql,
} from "npm:drizzle-orm@0.45.2";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function closeOrder({ db, actor, id }: OrderRequest) {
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

        if (order.status !== "reviewed") {
            throw new HttpError(409, "Invalid order status");

        }

        const [latest] = await tx
            .select({
                id: reportsTable.id,
                final_amount: reportsTable.final_amount,
            })
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(reportsTable.version))
            .limit(1);

        if (!latest) {
            throw new HttpError(409, "Approval required");

        }
        const [approval] = await tx
            .select({ id: managerReviewsTable.id })
            .from(managerReviewsTable)
            .where(
                and(
                    eq(managerReviewsTable.report_id, latest.id),
                    eq(managerReviewsTable.status, "approved"),
                ),
            )
            .limit(1);

        if (!approval) {
            throw new HttpError(409, "Approval required");

        }

        const payments = await tx
            .select({ amount: paymentsTable.amount })
            .from(paymentsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, paymentsTable.report_id),
            )
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(paymentsTable.created_at));

        const paid = payments.reduce(
            (total, payment) =>
                total + Math.round(Number(payment.amount) * 100),
            0,
        );

        const due = Math.round(Number(latest.final_amount) * 100);

        if (paid !== due) {
            throw new HttpError(409, "Payment balance not settled");

        }

        const [changed] = await tx
            .update(ordersTable)
            .set({
                status: "closed",
                closed_at: new Date(),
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
                action: "order.closed",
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
