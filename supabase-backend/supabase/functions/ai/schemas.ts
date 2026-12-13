import { z } from "npm:zod@4.6.7";

export const recordId = z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_-]+$/i);

export const jsonInput = z.record(z.string(), z.unknown());

export const emptyInput = z.strictObject({});

export const receiptId = z.uuid();

export const chatInput = z.strictObject({
    question: z.string().trim().min(1).max(700),
    history: z.array(z.string().trim().min(1).max(700)).max(3).optional(),
    session_company: z.string().min(1).max(80).optional(),
});

export const maxReceiptBytes = 4 * 1024 * 1024;

const currencies = new Set(Intl.supportedValuesOf("currency"));

const nullableText = (length: number) =>
    z.string().trim().min(1).max(length).nullable();

export const receiptFields = z.strictObject({
    payment_method: z
        .enum(["bank_transfer", "ewallet", "cash", "other"])
        .nullable(),
    amount: z
        .number()
        .min(0)
        .max(99_999_999)
        .refine(
            (amount) =>
                Math.abs(amount * 100 - Math.round(amount * 100)) < 0.00001,
        )
        .nullable(),
    currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .refine((code) => currencies.has(code))
        .nullable(),
    payment_date: z.iso.date().nullable(),
    transaction_reference: nullableText(120),
    customer_name: nullableText(150),
    service_type: nullableText(150),
    service_details: nullableText(600),
});

export const receiptOutput = z.strictObject({
    document_type: z.enum([
        "payment_receipt",
        "invoice",
        "service_report",
        "other",
    ]),
    fields: receiptFields,
});

export const severity = z.enum(["low", "medium", "high"]);

export const contextualFindings = z.strictObject({
    findings: z.array(
        z.strictObject({
            type: z.enum([
                "excessive_final_amount",
                "missing_service_photos",
                "unjustified_extra_charges",
                "inconsistent_service_details",
                "abnormal_job_duration",
                "payment_discrepancy",
                "incomplete_report",
                "invalid_amount",
                "inconsistent_timestamps",
                "other",
            ]),
            severity,
            description: z.string().trim().min(1).max(300),
            recommendation: z.string().trim().min(1).max(300),
        }),
    ),
});

export const draftReceiptOutput = receiptOutput.extend({
    extra_charges: z.number().min(0).max(99_999_999).nullable(),
    extra_charges_description: nullableText(500),
});

export const draftReceiptFile = z.file().min(1).max(maxReceiptBytes);

export const extractReceiptInput = z.strictObject({ payment_id: recordId });

export const reviewReceiptInput = z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("rejected") }),
    z.strictObject({
        status: z.literal("confirmed"),
        fields: receiptFields,
        correction_reason: z.string().trim().min(1).max(500).optional(),
    }),
]);

export const reviewFindingInput = z.strictObject({
    status: z.enum(["resolved", "dismissed"]),
    remarks: z.string().trim().min(1).max(500),
});
