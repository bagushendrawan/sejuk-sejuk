import { and, count, eq, gte, inArray, lt, sql } from "npm:drizzle-orm@0.45.2";
import { branches, orders } from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export async function getBranchPerformance({
    db,
    actor,
    input,
}: DashboardRequest) {
    return db.transaction(async (tx) => {
        const rows = await tx
            .select({
                branch_id: branches.id,
                name: branches.name,
                total_orders: count(orders.id),
                completed_orders:
                    sql<number>`count(${orders.id}) filter (where ${inArray(orders.status, ["job_done", "reviewed", "closed"])})`.mapWith(
                        Number,
                    ),
            })
            .from(branches)
            .leftJoin(
                orders,
                and(
                    eq(orders.branch_id, branches.id),
                    input.branch_id
                        ? eq(orders.branch_id, String(input.branch_id))
                        : undefined,
                    input.search ? sql`false` : undefined,
                    typeof input.from === "string"
                        ? gte(
                              orders.created_at,
                              new Date(input.from + "T00:00:00+08:00"),
                          )
                        : undefined,
                    typeof input.to === "string"
                        ? lt(
                              orders.created_at,
                              new Date(input.to + "T00:00:00+08:00"),
                          )
                        : undefined,
                ),
            )
            .where(eq(branches.company_id, actor.company_id))
            .groupBy(branches.id, branches.name)
            .orderBy(branches.id);

        const performance = rows.map((row) => ({
            ...row,
            completion_rate_pct: row.total_orders
                ? (100 * row.completed_orders) / row.total_orders
                : null,
        }));

        return {
            data: {
                category_key: "branch_id",
                label_key: "name",
                series: [
                    { key: "total_orders", label: "Total orders" },
                    { key: "completed_orders", label: "Completed orders" },
                ],
                rows: performance,
                unit: "count",
            },
        };

    });

}
