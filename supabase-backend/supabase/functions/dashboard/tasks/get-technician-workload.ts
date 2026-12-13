import { and, desc, eq, gte, inArray, isNull, lt, ne, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { assignments, users } from "../../_shared/schema.ts";
import { weekDate } from "../schemas.ts";
import type { DashboardRequest } from "../types.ts";

const DAY_MILLISECONDS = 86_400_000;
const WEEK_DAYS = 7;

export async function getTechnicianWorkload({ db, actor, input }: DashboardRequest) {
    const date = parseRequest(weekDate, input.week_date) ?? malaysiaDate(new Date());
    const monday = new Date(date + "T00:00:00Z");
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % WEEK_DAYS);
    const weekStart = monday.toISOString().slice(0, 10);
    const weekEnd = new Date(+monday + WEEK_DAYS * DAY_MILLISECONDS).toISOString().slice(0, 10);
    const start = new Date(weekStart + "T00:00:00+08:00");
    const end = new Date(weekEnd + "T00:00:00+08:00");
    return db.transaction(async tx => {
        const weekly = sql<number>`count(distinct ${assignments.order_id}) filter (where ${and(
            gte(assignments.assigned_at, start), lt(assignments.assigned_at, end), ne(assignments.status, "cancelled"),
        )})`.mapWith(Number);
        const rows = await tx.select({
            technician_id: users.id, name: users.name,
            assigned: sql<number>`count(${assignments.id}) filter (where ${and(isNull(assignments.ended_at), eq(assignments.status, "assigned"))})`.mapWith(Number),
            in_progress: sql<number>`count(${assignments.id}) filter (where ${and(isNull(assignments.ended_at), eq(assignments.status, "in_progress"))})`.mapWith(Number),
            weekly_jobs: weekly,
        }).from(users).leftJoin(assignments, eq(assignments.technician_id, users.id)).where(and(
            inArray(users.branch_id, companyBranchIds(tx, actor.company_id)), eq(users.role, "technician"), eq(users.status, "active"),
            input.branch_id ? eq(users.branch_id, String(input.branch_id)) : undefined,
            input.search ? sql`false` : undefined,
        )).groupBy(users.id, users.name).orderBy(desc(weekly), users.id);
        return {
            data: {
                category_key: "technician_id", label_key: "name",
                series: [
                    { key: "assigned", label: "Currently assigned" },
                    { key: "in_progress", label: "In progress" },
                    { key: "weekly_jobs", label: "Assigned this week" },
                ],
                rows, week_start: weekStart, week_end_exclusive: weekEnd, unit: "count",
            },
            meta: {
                task: "7.4", widget_id: "technician-workload", widget_type: "grouped_bar", title: "Technician workload",
                timezone: "Asia/Kuala_Lumpur", filters: { ...input, to_exclusive: input.to ?? null },
                generated_at: new Date().toISOString(),
            },
        };
    });
}

function malaysiaDate(value: Date) {
    return new Date(+value + 8 * 3_600_000).toISOString().slice(0, 10);
}
