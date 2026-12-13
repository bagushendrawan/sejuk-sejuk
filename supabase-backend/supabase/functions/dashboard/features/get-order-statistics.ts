import { orders } from "../../_shared/schema.ts";
import { and, count, eq, gte, inArray, lt, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { DashboardRequest } from "../types.ts";

const STATUSES = [
    "new",
    "assigned",
    "in_progress",
    "job_done",
    "reviewed",
    "closed",
    "postponed",
    "cancelled",
] as const;

export async function getOrderStatistics({
    db,
    actor,
    input,
}: DashboardRequest) {
    return db.transaction(async (tx) => {
        const counts = await tx
            .select({ status: orders.status, total: count() })
            .from(orders)
            .where(
                and(
                    inArray(
                        orders.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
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
            .groupBy(orders.status);

        const slices = STATUSES.map((status) => ({
            key: status,
            label: status,
            value: counts.find((row) => row.status === status)?.total ?? 0,
        }));

        const total = counts.reduce((sum, row) => sum + row.total, 0);

        return {
            data: { slices, total, unit: "count" },
        };

    });

}
