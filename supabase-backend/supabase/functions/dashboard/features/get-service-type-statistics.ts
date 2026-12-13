import { getServiceTypeRows } from "../queries/get-service-types.ts";
import type { DashboardRequest } from "../types.ts";

export async function getServiceTypeStatistics(request: DashboardRequest) {
    const { db, input } = request;

    return db.transaction(async (tx) => {
        const totals = await getServiceTypeRows(tx, request);

        const rows = totals.map((row) => ({
            ...row,
            revenue: Number(row.revenue),
        }));

        return {
            data: {
                category_key: "service_type",
                series: [{ key: "orders", label: "Orders", unit: "count" }],
                rows,
                metric_options: [
                    { key: "orders", unit: "count" },
                    { key: "revenue", unit: "MYR" },
                ],
            },
        };

    });

}
