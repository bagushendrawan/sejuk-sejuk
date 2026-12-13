import { z } from "npm:zod@4.6.7";
import {
    optionalText,
    passwordSchema,
    requiredText,
} from "../_shared/request-schema.ts";
import { coordinate } from "../_shared/validate-coordinates.ts";
import { userRole } from "../_shared/schema.ts";

const branchFields = {
    name: requiredText("name"),
    address: requiredText("address"),
    state: optionalText,
    district: optionalText,
    latitude: coordinate(90, "Invalid coordinate pair"),
    longitude: coordinate(180, "Invalid coordinate pair"),
};

export const createBranchInput = z.object(branchFields);

export const updateBranchInput = createBranchInput.partial();

export const updateCompanyInput = z.object({
    name: z.string().optional(),
    description: optionalText,
});

export const userRoleSchema = z.enum(userRole.enumValues, "Invalid role");

export const userStatusSchema = z.enum(
    ["active", "inactive"],
    "Invalid status",
);

const userProfile = z.object({
    name: requiredText("name"),
    email: requiredText("email").transform((email) =>
        email.trim().toLowerCase(),
    ),
    phone: optionalText,
});

export const createUserInput = userProfile.extend({
    branch_id: z.string().trim().optional().nullable(),
    role: userRoleSchema,
    password: passwordSchema,
});

export const updateUserInput = userProfile.partial();

export const transferInput = z.object({
    branch_id: requiredText("id"),
    reason: requiredText("reason"),
});

export const roleInput = z.object({
    reason: requiredText("reason"),
    role: userRoleSchema,
    branch_id: z.string().trim().optional().nullable(),
});

export const statusInput = z.object({
    reason: requiredText("reason"),
    status: userStatusSchema,
});
