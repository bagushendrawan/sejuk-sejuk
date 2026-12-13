import {
    assignments as assignmentsTable,
    orders as ordersTable,
    payments as paymentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import { signedUrl } from "../../_shared/signed-url.ts";
import { uploadFile } from "../../_shared/upload-file.ts";
import type { ReportRequest } from "../types.ts";

export async function uploadPaymentReceipt({
    db,
    actor,
    id,
    input,
    requestId,
}: ReportRequest) {
    if (input.caption != null && (typeof input.caption !== "string" || input.caption.length > 500)) {
        throw new HttpError(400, "Caption must be at most 500 characters");

    }

    let stagedUrl = "";

    try {
        const { receipt, previousUrl } = await db.transaction(async (tx) => {
            const [original] = await tx
                .select()
                .from(paymentsTable)
                .where(eq(paymentsTable.id, id));

            if (!original) {
                throw new HttpError(404, "Resource not found");

            }
            const [report] = await tx
                .select()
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
            // Read the current payment after locking the order, in case it changed while we waited.
            const [payment] = await tx
                .select()
                .from(paymentsTable)
                .where(eq(paymentsTable.id, id));

            if (!payment) {
                throw new HttpError(404, "Resource not found");

            }
            if (
                !["in_progress", "job_done", "reviewed"].includes(order.status)
            ) {
                throw new HttpError(409, "Invalid order status");

            }
            if (
                actor.role === "technician" &&
                payment.received_by !== actor.id
            ) {
                throw new HttpError(403, "Forbidden");

            }

            const bucket = "payment-receipts";

            const { path } = await uploadFile(
                input.file,
                bucket,
                `${actor.company_id}/${order.id}/${payment.id}`,
                {
                    allowVideo: false,
                },
            );

            const baseUrl = Deno.env.get("SUPABASE_URL")!;

            stagedUrl = `${baseUrl}/storage/v1/object/authenticated/${bucket}/${path}`;

            const [receipt] = await tx
                .update(paymentsTable)
                .set({ receipt_url: stagedUrl, receipt_caption: typeof input.caption === "string" ? input.caption.trim() || null : null })
                .where(eq(paymentsTable.id, payment.id))
                .returning();

            if (
                !receipt ||
                !(await writeAuditLog(tx, actor, {
                    action: "payment.receipt_uploaded",
                    entity_type: "payment",
                    entity_id: payment.id,
                    order_id: order.id,
                }))
            ) {
                throw new HttpError(404, "Resource not found");

            }

            return {
                receipt: {
                    ...receipt,
                    receipt_signed_url: await signedUrl(stagedUrl),
                },
                previousUrl: payment.receipt_url as string | null,
            };

        });

        stagedUrl = "";

        if (!previousUrl) return receipt;

        const [cleanup] = await Promise.allSettled([removeFile(previousUrl)]);

        const cleanupPending = cleanup.status === "rejected";

        if (cleanupPending) console.error("Storage cleanup failed", requestId);

        return { ...receipt, cleanup_pending: cleanupPending };

    } finally {
        if (stagedUrl) {
            const [cleanup] = await Promise.allSettled([removeFile(stagedUrl)]);

            if (cleanup.status === "rejected")
                console.error("Staged file cleanup failed", requestId);

        }
    }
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
