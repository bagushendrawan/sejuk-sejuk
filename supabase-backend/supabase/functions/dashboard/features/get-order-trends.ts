import { parseRequest } from "../../_shared/request-schema.ts";
import { getTrendRows } from "../queries/get-order-trends.ts";
import { orderTrendGranularity } from "../schemas.ts";
import type { DashboardRequest } from "../types.ts";

export async function getOrderTrends(request: DashboardRequest) {
    const { db, input } = request;

    const granularity = parseRequest(orderTrendGranularity, input.granularity);

    return db.transaction(async (tx) => {
        const totals = await getTrendRows(tx, request, granularity);

        const periodLength = granularity === "month" ? 7 : 10;

        const day = new Date(String(input.from) + "T00:00:00Z");

        const end = new Date(String(input.to) + "T00:00:00Z");

        const periods = new Set<string>();

        while (day < end) {
            periods.add(day.toISOString().slice(0, periodLength));

            day.setUTCDate(day.getUTCDate() + 1);

        }
        const points = [...periods].map((period) => {
            const row = totals.find((item) => item.period === period);

            return {
                period,
                created: row?.created ?? 0,
                completed: row?.completed ?? 0,
            };

        });

        return {
            data: {
                x_key: "period",
                series: [
                    { key: "created", label: "Created", unit: "count" },
                    { key: "completed", label: "Completed", unit: "count" },
                ],
                points,
                granularity,
            },
        };

    });

}
