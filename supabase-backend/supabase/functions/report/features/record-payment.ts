import { recordPaymentInput } from "../schemas.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { paymentSummary } from "../payment-summary.ts";
import {
    assignments as assignmentsTable,
    payments,
    orders as ordersTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, desc, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function recordPayment({ db, actor, id, input }: ReportRequest) {
    const paymentFields = parseRequest(recordPaymentInput, input);

    return db.transaction(async (tx) => {
        const [report] = await tx
            .select()
            .from(reportsTable)
            .where(eq(reportsTable.id, id));

        if (!report) {
            throw new HttpError(404, "Resource not found");

        }
        const orderId = report.order_id;

        if (typeof orderId !== "string" || !orderId.trim()) {
            throw new HttpError(400, "id is required");

        }
        const [order] = await tx
            .select()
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
        if (actor.role === "technician") {
            const [assignment] = await tx
                .select({ id: assignmentsTable.id })
                .from(assignmentsTable)
                .where(
                    and(
                        eq(assignmentsTable.order_id, order.id),
                        eq(assignmentsTable.technician_id, actor.id),
                    ),
                );

            if (!assignment) {
                throw new HttpError(404, "Resource not found");

            }
            if (report.technician_id !== actor.id) {
                throw new HttpError(403, "Forbidden");

            }
        }
        if (!["in_progress", "job_done", "reviewed"].includes(order.status)) {
            throw new HttpError(409, "Invalid order status");

        }
        const [latest] = await tx
            .select({ id: reportsTable.id })
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(reportsTable.version))
            .limit(1);

        if (latest?.id !== report.id) {
            throw new HttpError(409, "Report version changed");

        }

        const { amount } = paymentFields;

        const balance = await paymentSummary(tx, order.id);

        if (
            Math.round(amount * 100) >
            Math.round(Number(balance.outstanding) * 100)
        ) {
            throw new HttpError(409, "Payment exceeds balance");

        }

        const [payment] = await tx
            .insert(payments)
            .values({
                ...paymentFields,
                report_id: report.id,
                received_by: actor.id,
                amount: String(amount),
            })
            .returning();

        if (
            !payment ||
            !(await writeAuditLog(tx, actor, {
                action: "payment.recorded",
                entity_type: "payment",
                entity_id: payment.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return { payment, summary: await paymentSummary(tx, order.id) };

    });

}
