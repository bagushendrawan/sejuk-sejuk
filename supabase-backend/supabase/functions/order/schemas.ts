import { z } from "npm:zod@4.6.7";
import {
    amountSchema,
    optionalText,
    requiredText,
} from "../_shared/request-schema.ts";
import { coordinate } from "../_shared/validate-coordinates.ts";

const customerFields = z.object({
    name: requiredText("name"),
    phone: requiredText("phone"),
    address: optionalText,
});

export const reasonSchema = requiredText("reason");

export const createCustomerInput = customerFields;

export const updateCustomerInput = z.object({
    name: z.string().optional(),
    phone: z.string().optional(),
    address: z.string().optional(),
});

const timestamp = (field: string) =>
    z
        .union([z.string(), z.date()], "Invalid " + field)
        .transform((value) => new Date(value))
        .pipe(z.date("Invalid " + field))
        .nullish();

const versionFields = z.object({
    service_address: requiredText("service_address"),
    problem_description: requiredText("problem_description"),
    service_type: requiredText("service_type"),
    latitude: coordinate(90),
    longitude: coordinate(180),
    quoted_price: amountSchema.transform(String),
    scheduled_at: timestamp("scheduled_at"),
    due_at: timestamp("due_at"),
    admin_notes: optionalText,
});

export const scheduleSchema = z
    .object({ scheduled_at: z.date().nullish(), due_at: z.date().nullish() })
    .refine(
        ({ scheduled_at, due_at }) =>
            !scheduled_at || !due_at || due_at >= scheduled_at,
        "Due date precedes schedule",
    );

export const createOrderInput = versionFields.extend({
    branch_id: requiredText("branch_id"),
    customer_id: requiredText("customer_id"),
    technician_id: requiredText("technician_id"),
    quoted_price: amountSchema.transform(String),
    latitude: coordinate(90).refine(
        (value) => value != null,
        "latitude is required",
    ),
    longitude: coordinate(180).refine(
        (value) => value != null,
        "longitude is required",
    ),
    scheduled_at: timestamp("scheduled_at").refine(
        (value) => value != null,
        "scheduled_at is required",
    ),
    due_at: timestamp("due_at").refine(
        (value) => value != null,
        "due_at is required",
    ),
    admin_notes: requiredText("admin_notes"),
});

export const updateOrderInput = z.object({
    change_reason: requiredText("change_reason"),
    changes: versionFields.partial().nullish(),
});

export const postponeOrderInput = z.object({
    scheduled_at: requiredText("scheduled_at")
        .transform((value) => new Date(value))
        .pipe(z.date("Invalid scheduled_at")),
    due_at: timestamp("due_at"),
    reason: requiredText("reason"),
});
