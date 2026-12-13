import { z } from "npm:zod@4.6.7";
import { passwordSchema, requiredText } from "../_shared/request-schema.ts";

export const loginEmail = requiredText("email").transform((email) =>
    email.trim().toLowerCase(),
);

export const loginCredentials = z.object({
    email: z.string().max(254),
    password: z
        .string()
        .min(1)
        .refine((password) => new TextEncoder().encode(password).length <= 72),
});

export const currentPasswordSchema = z.string();

export const newPasswordSchema = passwordSchema;
