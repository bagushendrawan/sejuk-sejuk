import { and, eq, gte, inArray, lt, sql, sum } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { orders, payments, reports } from "../../_shared/schema.ts";
import { revenueGranularity } from "../schemas.ts";
import type { DashboardRequest } from "../types.ts";

export async function getRevenueStatistics({
    db,
    actor,
    input,
}: DashboardRequest) {
    const granularity = parseRequest(revenueGranularity, input.granularity);

    return db.transaction(async (tx) => {
        const format = granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";

        const period = sql<string>`to_char(${payments.created_at} at time zone 'Asia/Kuala_Lumpur', ${format})`;

        const totals = await tx
            .select({ period, amount: sum(payments.amount) })
            .from(payments)
            .innerJoin(reports, eq(reports.id, payments.report_id))
            .innerJoin(orders, eq(orders.id, reports.order_id))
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
                              payments.created_at,
                              new Date(input.from + "T00:00:00+08:00"),
                          )
                        : undefined,
                    typeof input.to === "string"
                        ? lt(
                              payments.created_at,
                              new Date(input.to + "T00:00:00+08:00"),
                          )
                        : undefined,
                ),
            )
            .groupBy(sql`1`);

        const periodLength = granularity === "month" ? 7 : 10;

        const day = new Date(String(input.from) + "T00:00:00Z");

        const end = new Date(String(input.to) + "T00:00:00Z");

        const periods = new Set<string>();

        while (day < end) {
            periods.add(day.toISOString().slice(0, periodLength));

            day.setUTCDate(day.getUTCDate() + 1);

        }
        const cents = new Map(
            totals.map((row) => [
                row.period,
                Math.round(Number(row.amount ?? 0) * 100),
            ]),
        );

        const points = [...periods].map((value) => ({
            period: value,
            revenue: (cents.get(value) ?? 0) / 100,
        }));

        const total =
            [...cents.values()].reduce((amount, value) => amount + value, 0) /
            100;

        return {
            data: {
                x_key: "period",
                series: [
                    { key: "revenue", label: "Cash received", unit: "MYR" },
                ],
                points,
                granularity,
                total,
            },
        };

    });

}
