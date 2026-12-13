import { and, eq, isNull, sql } from "npm:drizzle-orm@0.45.2";
import { encodeBase64 } from "jsr:@std/encoding@1.0.10/base64";
import { fileTypeFromBuffer } from "npm:file-type@21.0.0";
import { z } from "npm:zod@4.6.7";
import type { Database, Transaction } from "../_shared/database.ts";
import { HttpError } from "../_shared/http-error.ts";
import {
    assignments,
    branches,
    documentExtractions,
    orders,
    users,
} from "../_shared/schema.ts";
import { updatePaymentInTransaction } from "../report/features/update-payment.ts";
import {
    type AIRequest,
    auditAI,
    reserveBudget,
    storedJson,
    validated,
} from "./context.ts";
import { boundedBody, type ImagePart, modelName } from "./provider.ts";
import { documentPrompt, draftDocumentPrompt } from "./prompts.ts";
import {
    draftReceiptFile,
    draftReceiptOutput,
    extractReceiptInput,
    maxReceiptBytes,
    receiptId,
    receiptOutput,
    recordId,
    reviewReceiptInput,
} from "./schemas.ts";
import { renderReceiptPages } from "./receipt-pdf.ts";

type Payment = {
    payment_id: string;

    order_id: string;

    receipt_url: string | null;

};

type OwnedReceipt = Payment & { object_path: string };

async function ownedPayment(
    db: Database | Transaction,
    actor: AIRequest["actor"],
    id: string,
    lock = false,
): Promise<OwnedReceipt> {
    const [payment] = await db.execute<Payment>(sql`
        select p.id::text as payment_id, p.receipt_url, o.id::text as order_id
        from company_service.payments p join company_service.reports r on r.id = p.report_id
        join company_service.orders o on o.id = r.order_id join company_service.branches b on b.id = o.branch_id
        join company_service.assignments a on a.id = r.assignment_id and a.order_id = o.id
        where p.id::text = ${id} and b.company_id::text = ${actor.company_id}
          and (${actor.role} = 'admin' or (p.received_by::text = ${actor.id} and r.technician_id::text = ${actor.id} and a.technician_id::text = ${actor.id}))
        ${lock ? sql`for update of o` : sql``}
    `);

    if (!payment?.receipt_url)
        throw new HttpError(404, "Payment receipt not found");

    // Receipt uploads and payment edits serialize on the order. Read the
    // receipt again after acquiring that lock to see any completed replacement.
    if (lock) return ownedPayment(db, actor, id);

    const scope = [actor.company_id, payment.order_id, payment.payment_id]
        .map((part) => validated(recordId, part))
        .join("/");

    const prefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/authenticated/payment-receipts/${scope}/`;

    if (!payment.receipt_url.startsWith(prefix))
        throw new HttpError(409, "Invalid stored receipt reference");

    const file = payment.receipt_url.slice(prefix.length);

    if (!receiptId.safeParse(file).success)
        throw new HttpError(409, "Invalid stored receipt reference");

    return { ...payment, object_path: scope + "/" + file };

}

export async function receiptMedia(
    bytes: Uint8Array,
    mime: string,
    signal?: AbortSignal,
): Promise<ImagePart[]> {
    const detected = await fileTypeFromBuffer(bytes).catch(() => undefined);

    if (
        detected?.mime !== mime ||
        !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
            mime,
        )
    ) {
        throw new HttpError(415, "Invalid receipt file");

    }
    const isPdf = mime === "application/pdf";

    const pages = isPdf
        ? await renderReceiptPages(bytes, maxReceiptBytes, signal)
        : [bytes];

    return pages.map((page) => ({
        type: "image_url",
        image_url: {
            url: `data:${isPdf ? "image/png" : mime};base64,${encodeBase64(page)}`,
        },
    }));

}

export async function downloadReceipt(
    objectPath: string,
    signal: AbortSignal,
    send: typeof fetch = fetch,
) {
    const segments = objectPath.split("/");

    if (
        segments.length !== 4 ||
        !segments
            .slice(0, 3)
            .every(
                (part) =>
                    recordId.safeParse(part).success && part === part.trim(),
            ) ||
        !receiptId.safeParse(segments[3]).success
    )
        throw new HttpError(400, "Invalid receipt reference");

    const url = Deno.env.get("SUPABASE_URL");

    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !key)
        throw new HttpError(503, "Receipt storage is unavailable");

    const deadline = AbortSignal.any([signal, AbortSignal.timeout(8000)]);

    try {
        const response = await send(
            `${url}/storage/v1/object/authenticated/payment-receipts/${objectPath}`,
            {
                headers: { Authorization: `Bearer ${key}`, apikey: key },
                redirect: "error",
                signal: deadline,
            },
        );

        if (!response.ok) {
            void response.body?.cancel().catch(() => undefined);

            throw new HttpError(502, "Receipt file is unavailable");

        }
        const bytes = await boundedBody(
            response.body,
            maxReceiptBytes,
            new HttpError(413, "AI receipt review supports files up to 4 MB"),
        );

        return await receiptMedia(
            bytes,
            response.headers
                .get("Content-Type")
                ?.split(";")[0]
                .trim()
                .toLowerCase() ?? "",
            deadline,
        );

    } catch (error) {
        if (signal.aborted) throw new HttpError(499, "AI request canceled");

        if (deadline.aborted)
            throw new HttpError(504, "Receipt download timed out");

        if (error instanceof HttpError) throw error;

        throw new HttpError(502, "Receipt file is unavailable");

    }
}

export function extractedReceipt(value: z.infer<typeof receiptOutput>) {
    const { document_type, fields } = receiptOutput.parse(value);

    return {
        document_type,
        fields:
            document_type === "payment_receipt"
                ? fields
                : {
                      ...fields,
                      amount: null,
                      payment_method: null,
                      payment_date: null,
                      transaction_reference: null,
                  },
    };

}

export async function extractDraftReceipt({
    db,
    actor,
    infer,
    input,
    signal,
}: AIRequest) {
    const orderId = validated(recordId, input.order_id);

    const file = validated(
        draftReceiptFile,
        input.file,
        "Choose a receipt up to 4 MB",
    );

    const [order] = await db
        .select({ id: orders.id })
        .from(orders)
        .innerJoin(branches, eq(branches.id, orders.branch_id))
        .innerJoin(assignments, eq(assignments.order_id, orders.id))
        .where(
            and(
                eq(orders.id, orderId),
                eq(branches.company_id, actor.company_id),
                eq(assignments.technician_id, actor.id),
                isNull(assignments.ended_at),
                eq(orders.status, "in_progress"),
            ),
        )
        .limit(1);

    if (!order) throw new HttpError(404, "Order not found");

    if (Deno.env.get("AI_DOCUMENT_ENABLED") !== "true")
        throw new HttpError(503, "External receipt processing is disabled");

    await reserveBudget(db, actor);

    const images = await receiptMedia(
        new Uint8Array(await file.arrayBuffer()),
        file.type,
        signal,
    );

    const result = await infer({
        model: "AI_DOCUMENT_MODEL",
        system: draftDocumentPrompt,
        input: {
            task: "Read the receipt and extract the stated payment and any explicitly itemized extra charge.",
            pages: images.length,
        },
        schema: draftReceiptOutput,
        signal,
        images,
    });

    const data = extractedReceipt({
        document_type: result.document_type,
        fields: result.fields,
    });

    await db.transaction((tx) =>
        auditAI(
            tx,
            actor,
            "document_draft_extracted",
            { type: "order", id: orderId, order: orderId },
            { model: modelName("AI_DOCUMENT_MODEL") },
        ),
    );

    return {
        ...data,
        extra_charges: result.extra_charges,
        extra_charges_description: result.extra_charges_description,
    };

}

export async function extractDocument(
    request: AIRequest,
    download = downloadReceipt,
) {
    const { db, actor, infer, input, signal } = request;

    const { payment_id } = validated(extractReceiptInput, input);

    const payment = await ownedPayment(db, actor, payment_id);

    if (Deno.env.get("AI_DOCUMENT_ENABLED") !== "true")
        throw new HttpError(503, "External receipt processing is disabled");

    const model = modelName("AI_DOCUMENT_MODEL");

    const [run] = await db.execute<{ id: string; lease: string }>(sql`
        insert into ai_service.document_extractions as d (company_id, uploaded_by, payment_id, object_path, model, status)
        select b.company_id, u.id, p.id, ${payment.object_path}, ${model}, 'processing'
        from company_service.users u join company_service.branches b on b.id = u.branch_id
        cross join company_service.payments p
        where u.id::text = ${actor.id} and b.company_id::text = ${actor.company_id} and p.id::text = ${payment_id}
        on conflict (payment_id, object_path, uploaded_by) do update
            set status = 'processing', model = ${model}, created_at = clock_timestamp(), error_message = null
        where d.status in ('failed', 'rejected') or (d.status = 'processing' and d.created_at < now() - interval '2 minutes')
        returning id, created_at::text as lease
    `);

    if (!run) {
        const [existing] = await db
            .select({
                id: documentExtractions.id,
                status: documentExtractions.status,
                extracted_data: documentExtractions.extracted_data,
                confirmed_data: documentExtractions.confirmed_data,
            })
            .from(documentExtractions)
            .where(
                and(
                    eq(documentExtractions.company_id, actor.company_id),
                    eq(documentExtractions.uploaded_by, actor.id),
                    eq(documentExtractions.payment_id, payment_id),
                    eq(documentExtractions.object_path, payment.object_path),
                ),
            );

        if (!existing)
            throw new HttpError(409, "Receipt changed; reload and try again");

        return {
            ...existing,
            extracted_data: storedJson(existing.extracted_data),
            confirmed_data: storedJson(existing.confirmed_data),
        };

    }
    const entity = {
        type: "payment",
        id: payment_id,
        order: payment.order_id,
    } as const;

    try {
        await reserveBudget(db, actor);

        const images = await download(payment.object_path, signal);

        const data = extractedReceipt(
            await infer({
                model: "AI_DOCUMENT_MODEL",
                system: documentPrompt,
                input: {
                    task: "Read all attached page images in order as one document. Extract fields only from a payment receipt.",
                    pages: images.length,
                },
                schema: receiptOutput,
                signal,
                images,
            }),
        );

        if (data.document_type !== "payment_receipt") {
            throw new HttpError(
                422,
                "This attachment could not be verified as a payment receipt. You can enter payment details manually.",
            );

        }
        return await db.transaction(async (tx) => {
            const [row] = await tx
                .update(documentExtractions)
                .set({
                    status: "extracted",
                    extracted_data: sql`${JSON.stringify(data)}::text::jsonb`,
                })
                .where(
                    and(
                        eq(documentExtractions.id, run.id),
                        eq(documentExtractions.status, "processing"),
                        eq(
                            documentExtractions.created_at,
                            sql`${run.lease}::text::timestamptz`,
                        ),
                    ),
                )
                .returning({
                    id: documentExtractions.id,
                    status: documentExtractions.status,
                    extracted_data: documentExtractions.extracted_data,
                });

            if (!row) throw new HttpError(409, "Extraction was restarted");

            await auditAI(tx, actor, "document_extracted", entity, {
                extraction_id: run.id,
                model,
            });

            return row;

        });

    } catch (error) {
        await db.transaction(async (tx) => {
            const [row] = await tx
                .update(documentExtractions)
                .set({
                    status: "failed",
                    error_message: "Extraction did not complete",
                })
                .where(
                    and(
                        eq(documentExtractions.id, run.id),
                        eq(documentExtractions.status, "processing"),
                        eq(
                            documentExtractions.created_at,
                            sql`${run.lease}::text::timestamptz`,
                        ),
                    ),
                )
                .returning({ id: documentExtractions.id });

            if (row)
                await auditAI(tx, actor, "document_failed", entity, {
                    extraction_id: run.id,
                    model,
                });

        });

        throw error;

    }
}

export async function reviewDocument({ db, actor, id, input }: AIRequest) {
    const key = validated(receiptId, id);

    const decision = validated(reviewReceiptInput, input);

    return await db.transaction(async (tx) => {
        const [row] = await tx
            .select({
                payment_id: documentExtractions.payment_id,
                object_path: documentExtractions.object_path,
                status: documentExtractions.status,
                extracted_data: documentExtractions.extracted_data,
            })
            .from(documentExtractions)
            .where(
                and(
                    eq(documentExtractions.id, key),
                    eq(documentExtractions.company_id, actor.company_id),
                    eq(documentExtractions.uploaded_by, actor.id),
                ),
            )
            .for("update");

        if (!row) throw new HttpError(404, "Extraction not found");

        const payment = await ownedPayment(tx, actor, row.payment_id, true);

        if (payment.object_path !== row.object_path)
            throw new HttpError(
                409,
                "Receipt was replaced; extract the current receipt",
            );

        if (row.status === decision.status)
            return { id: key, status: row.status };

        if (row.status !== "extracted")
            throw new HttpError(409, "Extraction is not available for review");

        const fields =
            decision.status === "confirmed"
                ? extractedReceipt({
                      document_type: receiptOutput.parse(
                          storedJson(row.extracted_data),
                      ).document_type,
                      fields: decision.fields,
                  }).fields
                : null;

        const correction =
            decision.status === "confirmed" && decision.correction_reason;

        if (correction) {
            if (actor.role !== "admin")
                throw new HttpError(403, "Only admins can correct payments");

            if (
                fields?.amount == null ||
                fields.amount <= 0 ||
                fields.currency !== "MYR" ||
                !fields.payment_method ||
                fields.payment_method === "other"
            ) {
                throw new HttpError(
                    400,
                    "Payment correction requires a positive MYR amount and supported method from a receipt",
                );

            }
            await updatePaymentInTransaction(tx, {
                actor,
                id: payment.payment_id,
                changes: {
                    amount: fields.amount,
                    payment_method:
                        fields.payment_method === "ewallet"
                            ? "e_wallet"
                            : fields.payment_method,
                    reason: correction,
                },
            });

        }
        await tx
            .update(documentExtractions)
            .set({
                status: decision.status,
                confirmed_data: sql`${fields ? JSON.stringify(fields) : null}::text::jsonb`,
                confirmed_by: sql`(${tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id))})`,
                confirmed_at: sql`clock_timestamp()`,
            })
            .where(eq(documentExtractions.id, key));

        await auditAI(
            tx,
            actor,
            "document_" + decision.status,
            {
                type: "payment",
                id: payment.payment_id,
                order: payment.order_id,
            },
            { extraction_id: key, payment_corrected: Boolean(correction) },
        );

        return { id: key, status: decision.status };

    });

}
