import { z } from "npm:zod@4.6.7";
import { HttpError } from "./http-error.ts";

export const jsonObjectSchema = z.record(z.string(), z.unknown());

export const requestSchema = jsonObjectSchema.superRefine((input, context) => {
    for (const key of ["from", "to"] as const) {
        const value = input[key];

        if (
            value !== undefined &&
            (typeof value !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
                !Number.isFinite(Date.parse(value)) ||
                new Date(value).toISOString().slice(0, 10) !== value)
        ) {
            context.addIssue({
                code: "custom",
                message: "Invalid " + key + " date",
            });

            return;

        }
    }
    if (
        typeof input.from === "string" &&
        typeof input.to === "string" &&
        input.from >= input.to
    ) {
        context.addIssue({ code: "custom", message: "Invalid date range" });

    }
});

const DEFAULT_PAGE_SIZE = 20;

const MAX_PAGE_SIZE = 100;

export const paginationSchema = z.object({
    page: z.preprocess((value) => value ?? 1, z.coerce.number().int().min(1)),
    limit: z.preprocess(
        (value) => value ?? DEFAULT_PAGE_SIZE,
        z.coerce.number().int().min(1).max(MAX_PAGE_SIZE),
    ),
});

export const requiredText = (field: string) => {
    const message = field + " is required";

    return z
        .string(message)
        .refine((value) => value.trim().length > 0, message);

};

export const identifierSchema = requiredText("id");

export const amountSchema = z
    .number()
    .min(0)
    .max(9_999_999_999.99)
    .refine(
        (amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 0.001,
    );

export const optionalText = z.string().nullish();

export const passwordSchema = z
    .string("Password is required")
    .refine(
        (password) =>
            password.length >= 8 &&
            new TextEncoder().encode(password).length <= 72,
        "Password must be 8–72 bytes",
    );

export function parseRequest<T>(
    schema: z.ZodType<T>,
    input: unknown,
    message?: string,
): T {
    const result = schema.safeParse(input);

    if (!result.success)
        throw new HttpError(400, message ?? result.error.issues[0].message);

    return result.data;

}
