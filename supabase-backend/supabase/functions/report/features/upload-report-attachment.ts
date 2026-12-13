import {
    assignments as assignmentsTable,
    managerReviews as managerReviewsTable,
    orders as ordersTable,
    reportAttachments as reportAttachmentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, count, desc, eq, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import { signedUrl } from "../../_shared/signed-url.ts";
import { uploadFile } from "../../_shared/upload-file.ts";
import type { ReportRequest } from "../types.ts";

const MAX_ATTACHMENTS = 6;

export async function uploadReportAttachment({
    db,
    actor,
    id,
    input,
    requestId,
}: ReportRequest) {
    if (input.caption != null && (typeof input.caption !== "string" || input.caption.length > 500)) {
        throw new HttpError(400, "Caption must be at most 500 characters");

    }

    let stagedPath = "";

    try {
        const result = await db.transaction(async (tx) => {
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
            if (!["in_progress", "job_done"].includes(order.status)) {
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
            const [review] = await tx
                .select({ id: managerReviewsTable.id })
                .from(managerReviewsTable)
                .where(eq(managerReviewsTable.report_id, report.id))
                .limit(1);

            if (review) {
                throw new HttpError(409, "Report already reviewed");

            }

            const [existing] = await tx
                .select({ total: count() })
                .from(reportAttachmentsTable)
                .where(eq(reportAttachmentsTable.report_id, report.id));

            if (existing.total >= MAX_ATTACHMENTS) {
                throw new HttpError(409, "Maximum six attachments");

            }
            const bucket = "report-attachments";

            const { path, file_name, mime_type, file_size } = await uploadFile(
                input.file,
                bucket,
                `${actor.company_id}/${order.id}/${report.id}`,
            );

            stagedPath = path;

            const baseUrl = Deno.env.get("SUPABASE_URL")!;

            const url = `${baseUrl}/storage/v1/object/authenticated/${bucket}/${path}`;

            const [attachment] = await tx
                .insert(reportAttachmentsTable)
                .values({
                    report_id: report.id,
                    document_url: url,
                    file_name,
                    caption: typeof input.caption === "string" ? input.caption.trim() || null : null,
                    mime_type,
                    file_size,
                })
                .returning({
                    id: reportAttachmentsTable.id,
                    report_id: reportAttachmentsTable.report_id,
                    file_url: reportAttachmentsTable.document_url,
                    file_name: reportAttachmentsTable.file_name,
                    caption: reportAttachmentsTable.caption,
                    mime_type: reportAttachmentsTable.mime_type,
                    file_size: sql<string>`${reportAttachmentsTable.file_size}::text`,
                    created_at: reportAttachmentsTable.created_at,
                });

            if (
                !attachment ||
                !(await writeAuditLog(tx, actor, {
                    action: "report.attachment_added",
                    entity_type: "report_attachment",
                    entity_id: attachment.id,
                    order_id: order.id,
                }))
            ) {
                throw new HttpError(404, "Resource not found");

            }

            return { ...attachment, signed_url: await signedUrl(url) };

        });

        stagedPath = "";

        return result;

    } finally {
        if (stagedPath) {
            const [cleanup] = await Promise.allSettled([
                removeStagedAttachment(stagedPath),
            ]);

            if (cleanup.status === "rejected")
                console.error("Staged file cleanup failed", requestId);

        }
    }
}

async function removeStagedAttachment(path: string) {
    const storage = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    ).storage;

    const { error } = await storage.from("report-attachments").remove([path]);

    if (error) throw error;

}
