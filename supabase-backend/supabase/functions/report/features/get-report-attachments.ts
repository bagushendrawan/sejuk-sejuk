import {
    assignments as assignmentsTable,
    orders as ordersTable,
    reportAttachments as reportAttachmentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { signedUrl } from "../../_shared/signed-url.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function getReportAttachments({ db, actor, id }: ReportRequest) {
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

        return {
            attachments: await Promise.all(
                attachments.map(async (row) => ({
                    ...row,
                    signed_url: await signedUrl(row.file_url),
                })),
            ),
        };

    });

}
