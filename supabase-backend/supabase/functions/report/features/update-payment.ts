import type { z } from "npm:zod@4.6.7";
import { updatePaymentInput } from "../schemas.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { paymentSummary } from "../payment-summary.ts";
import {
    orders as ordersTable,
    payments as paymentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function updatePayment({ db, actor, id, input }: ReportRequest) {
    const changes = parseRequest(updatePaymentInput, input);

    return db.transaction((tx) =>
        updatePaymentInTransaction(tx, { actor, id, changes }),
    );

}

export async function updatePaymentInTransaction(
    tx: Transaction,
    {
        actor,
        id,
        changes,
    }: Pick<ReportRequest, "actor" | "id"> & {
        changes: z.infer<typeof updatePaymentInput>;

    },
) {
    const [original] = await tx
        .select()
        .from(paymentsTable)
        .where(eq(paymentsTable.id, id));

    if (!original) {
        throw new HttpError(404, "Resource not found");

    }
    const [report] = await tx
        .select({ order_id: reportsTable.order_id })
        .from(reportsTable)
        .where(eq(reportsTable.id, original.report_id));

    if (!report) {
        throw new HttpError(404, "Resource not found");

    }
    const orderId = report.order_id;

    if (typeof orderId !== "string" || !orderId.trim()) {
        throw new HttpError(400, "id is required");

    }
    const [order] = await tx
        .select({ id: ordersTable.id, status: ordersTable.status })
        .from(ordersTable)
        .where(
            and(
                eq(ordersTable.id, orderId),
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
    // Read the current payment after locking the order, in case it changed while we waited.
    const [payment] = await tx
        .select()
        .from(paymentsTable)
        .where(eq(paymentsTable.id, id));

    if (!payment) {
        throw new HttpError(404, "Resource not found");

    }
    if (!["in_progress", "job_done", "reviewed"].includes(order.status)) {
        throw new HttpError(409, "Invalid order status");

    }

    const { reason, ...updates } = changes;

    const { amount } = updates;

    if (amount !== undefined) {
        const balance = await paymentSummary(tx, order.id);

        const revisedTotal =
            Math.round(balance.total_paid * 100) -
            Math.round(Number(payment.amount) * 100) +
            Math.round(amount * 100);

        if (revisedTotal > Math.round(Number(balance.final_amount) * 100)) {
            throw new HttpError(409, "Payment exceeds balance");

        }
    }
    const [changed] = await tx
        .update(paymentsTable)
        .set({
            ...updates,
            amount: amount === undefined ? undefined : String(amount),
        })
        .where(eq(paymentsTable.id, payment.id))
        .returning();

    if (
        !changed ||
        !(await writeAuditLog(tx, actor, {
            action: "payment.corrected",
            entity_type: "payment",
            entity_id: payment.id,
            order_id: order.id,
            metadata: { reason, changes: updates },
        }))
    ) {
        throw new HttpError(404, "Resource not found");

    }
    return { payment: changed, summary: await paymentSummary(tx, order.id) };

}
