import {
    and,
    desc,
    eq,
    gte,
    inArray,
    lt,
    ne,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { assignments, users } from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

const DAY_MILLISECONDS = 86_400_000;

const WEEK_DAYS = 7;

export async function getTechnicianWorkload({
    db,
    actor,
    input,
}: DashboardRequest) {
    const end =
        typeof input.to === "string"
            ? new Date(input.to + "T00:00:00+08:00")
            : new Date();

    const start =
        typeof input.from === "string"
            ? new Date(input.from + "T00:00:00+08:00")
            : new Date(+end - WEEK_DAYS * DAY_MILLISECONDS);

    return db.transaction(async (tx) => {
        const weekly =
            sql<number>`count(distinct ${assignments.order_id}) filter (where ${and(
                gte(assignments.assigned_at, start),
                lt(assignments.assigned_at, end),
                ne(assignments.status, "cancelled"),
            )})`.mapWith(Number);

        const rows = await tx
            .select({
                technician_id: users.id,
                name: users.name,
                total_orders: weekly,
                completed_orders:
                    sql<number>`count(distinct ${assignments.order_id}) filter (where ${and(gte(assignments.assigned_at, start), lt(assignments.assigned_at, end), eq(assignments.status, "completed"))})`.mapWith(
                        Number,
                    ),
            })
            .from(users)
            .leftJoin(assignments, eq(assignments.technician_id, users.id))
            .where(
                and(
                    inArray(
                        users.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                    eq(users.role, "technician"),
                    eq(users.status, "active"),
                    input.branch_id
                        ? eq(users.branch_id, String(input.branch_id))
                        : undefined,
                    input.search ? sql`false` : undefined,
                ),
            )
            .groupBy(users.id, users.name)
            .orderBy(desc(weekly), users.id);

        return {
            data: {
                category_key: "technician_id",
                label_key: "name",
                series: [
                    { key: "total_orders", label: "Total orders" },
                    { key: "completed_orders", label: "Completed orders" },
                ],
                rows,
                unit: "count",
            },
        };

    });

}
