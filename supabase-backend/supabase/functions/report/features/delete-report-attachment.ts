import {
    assignments as assignmentsTable,
    managerReviews as managerReviewsTable,
    orders as ordersTable,
    reportAttachments as reportAttachmentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, desc, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function deleteReportAttachment({
    db,
    actor,
    id,
    attachmentId,
    requestId,
}: ReportRequest) {
    const url = await db.transaction(async (tx) => {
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

        const [attachment] = await tx
            .delete(reportAttachmentsTable)
            .where(
                and(
                    eq(reportAttachmentsTable.id, attachmentId),
                    eq(reportAttachmentsTable.report_id, report.id),
                ),
            )
            .returning({
                id: reportAttachmentsTable.id,
                document_url: reportAttachmentsTable.document_url,
            });

        if (
            !attachment ||
            !(await writeAuditLog(tx, actor, {
                action: "report.attachment_deleted",
                entity_type: "report_attachment",
                entity_id: attachment.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return attachment.document_url as string;

    });

    const [cleanup] = await Promise.allSettled([removeFile(url)]);

    const cleanupPending = cleanup.status === "rejected";

    if (cleanupPending) console.error("Storage cleanup failed", requestId);

    return { deleted: true, cleanup_pending: cleanupPending };

}

async function removeFile(url: string) {
    const baseUrl = Deno.env.get("SUPABASE_URL")!;

    const prefix = `${baseUrl}/storage/v1/object/authenticated/`;

    if (!url.startsWith(prefix)) {
        throw new HttpError(500, "Invalid stored file URL");

    }
    const [bucket, ...path] = url.slice(prefix.length).split("/");

    if (bucket !== "report-attachments" && bucket !== "payment-receipts") {
        throw new HttpError(500, "Invalid bucket");

    }
    const storage = createClient(
        baseUrl,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    ).storage;

    const { error } = await storage.from(bucket).remove([path.join("/")]);

    if (error) throw error;

}
