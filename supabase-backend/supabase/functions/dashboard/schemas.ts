import { z } from "npm:zod@4.6.7";

export const revenueGranularity = z
    .enum(["day", "month"], "Invalid granularity")
    .default("month");

export const orderTrendGranularity = z
    .enum(["day", "month"], "Invalid granularity")
    .default("day");

export const weekDate = z.iso.date("Invalid week").optional();

const MAX_DATE_RANGE_DAYS = 366;

const DAY_MILLISECONDS = 86_400_000;

export const dashboardDates = z
    .object({ from: z.string().optional(), to: z.string().optional() })
    .superRefine(({ from, to }, context) => {
        if (
            from &&
            to &&
            Date.parse(to) - Date.parse(from) >
                MAX_DATE_RANGE_DAYS * DAY_MILLISECONDS
        ) {
            context.addIssue({
                code: "custom",
                message: "Date range exceeds 366 days",
            });

        }
    });

export const requiredDashboardDates = dashboardDates.superRefine(
    ({ from, to }, context) => {
        if (!from)
            context.addIssue({ code: "custom", message: "from is required" });

        else if (!to)
            context.addIssue({ code: "custom", message: "to is required" });

    },
);

const DEFAULT_ACTIVITY_LIMIT = 20;

const MAX_ACTIVITY_LIMIT = 100;

export const recentActivityLimit = z.preprocess(
    (value) => value ?? DEFAULT_ACTIVITY_LIMIT,
    z.coerce.number().int().min(1).max(MAX_ACTIVITY_LIMIT),
);
