import {
    assignments as assignmentsTable,
    managerReviews as managerReviewsTable,
    orders as ordersTable,
    payments as paymentsTable,
    reportAttachments as reportAttachmentsTable,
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
import { signedUrl } from "../../_shared/signed-url.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function getReportDetails({ db, actor, id }: ReportRequest) {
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

        const payments = await tx
            .select(getTableColumns(paymentsTable))
            .from(paymentsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, paymentsTable.report_id),
            )
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(paymentsTable.created_at));

        const attachments = await tx
            .select({
                id: reportAttachmentsTable.id,
                report_id: reportAttachmentsTable.report_id,
                file_url: reportAttachmentsTable.document_url,
                file_name: reportAttachmentsTable.file_name,
                caption: reportAttachmentsTable.caption,
                mime_type: reportAttachmentsTable.mime_type,
                file_size: sql<string>`${reportAttachmentsTable.file_size}::text`,
                created_at: reportAttachmentsTable.created_at,
            })
            .from(reportAttachmentsTable)
            .where(eq(reportAttachmentsTable.report_id, report.id));

        const signedAttachments = await Promise.all(
            attachments.map(async (row) => ({
                ...row,
                signed_url: await signedUrl(row.file_url),
            })),
        );

        const signedPayments = await Promise.all(
            payments
                .filter(
                    (row) =>
                        actor.role !== "technician" ||
                        row.report_id === report.id,
                )
                .map(async (row) => ({
                    ...row,
                    receipt_signed_url: row.receipt_url
                        ? await signedUrl(row.receipt_url)
                        : null,
                })),
        );

        const reviews = await tx
            .select()
            .from(managerReviewsTable)
            .where(eq(managerReviewsTable.report_id, report.id))
            .orderBy(desc(managerReviewsTable.created_at));

        return {
            report,
            attachments: signedAttachments,
            payments: signedPayments,
            reviews,
            summary: await paymentSummary(tx, order.id),
        };

    });

}

async function paymentSummary(tx: Transaction, orderId: string) {
    const [latest] = await tx
        .select({ final_amount: reportsTable.final_amount })
        .from(reportsTable)
        .where(eq(reportsTable.order_id, orderId))
        .orderBy(desc(reportsTable.version))
        .limit(1);

    const payments = await tx
        .select({ amount: paymentsTable.amount })
        .from(paymentsTable)
        .innerJoin(reportsTable, eq(reportsTable.id, paymentsTable.report_id))
        .where(eq(reportsTable.order_id, orderId))
        .orderBy(desc(paymentsTable.created_at));

    const paid = payments.reduce(
        (sum, payment) => sum + Math.round(Number(payment.amount) * 100),
        0,
    );

    const due = latest ? Math.round(Number(latest.final_amount) * 100) : null;

    return {
        final_amount: due === null ? null : due / 100,
        total_paid: paid / 100,
        outstanding: due === null ? null : Math.max(due - paid, 0) / 100,
        overpaid: due === null ? null : Math.max(paid - due, 0) / 100,
        currency: "MYR",
    };

}
