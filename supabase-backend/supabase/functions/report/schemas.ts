import { z } from "npm:zod@4.6.7";
import {
    amountSchema,
    optionalText,
    requiredText,
} from "../_shared/request-schema.ts";
import { paymentMethod } from "../_shared/schema.ts";

const positiveAmount = amountSchema.refine(
    (amount) => amount > 0,
    "Payment must be positive",
);

const method = requiredText("payment_method").pipe(
    z.enum(paymentMethod.enumValues, "Invalid payment method"),
);

const paymentFields = z.object({
    amount: positiveAmount,
    payment_method: method,
    remarks: optionalText,
});

export const recordPaymentInput = paymentFields;

export const updatePaymentInput = paymentFields
    .partial()
    .extend({ reason: requiredText("reason") })
    .refine(
        ({ amount, payment_method, remarks }) =>
            amount !== undefined ||
            payment_method !== undefined ||
            remarks !== undefined,
        "No changes supplied",
    );

const reportFields = z.object({
    work_done: requiredText("work_done"),
    extra_charges: amountSchema,
    extra_charges_description: optionalText,
    remarks: optionalText,
});

function hasChargeDescription(report: z.infer<typeof reportFields>) {
    return (
        report.extra_charges === 0 ||
        Boolean(report.extra_charges_description?.trim())
    );

}

export const submitReportInput = reportFields
    .extend({ order_id: requiredText("order_id") })
    .refine(hasChargeDescription, "extra_charges_description is required");

export const reviseReportInput = reportFields
    .extend({ revision_reason: requiredText("revision_reason") })
    .refine(hasChargeDescription, "extra_charges_description is required");
