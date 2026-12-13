import { z } from "npm:zod@4.6.7";
import { optionalText, requiredText } from "../_shared/request-schema.ts";

const score = z
    .number("Score must be 1–5")
    .int("Score must be 1–5")
    .min(1, "Score must be 1–5")
    .max(5, "Score must be 1–5");

export const createFeedbackInput = z.object({ score, remarks: optionalText });

export const updateFeedbackInput = createFeedbackInput
    .partial()
    .extend({ reason: requiredText("reason") })
    .refine(
        ({ score, remarks }) => score !== undefined || remarks !== undefined,
        "No changes supplied",
    );

export const approveReportInput = z.object({ remarks: optionalText });

export const rejectReportInput = z.object({ remarks: requiredText("remarks") });
