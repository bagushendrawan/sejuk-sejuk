import { getServiceTypeRows } from "../queries/get-service-types.ts";
import type { DashboardRequest } from "../types.ts";

export async function getServiceTypeStatistics(request: DashboardRequest) {
    const { db, input } = request;
    return db.transaction(async tx => {
        const totals = await getServiceTypeRows(tx, request);
        const rows = totals.map(row => ({ ...row, revenue: Number(row.revenue) }));
        return {
            data: {
                category_key: "service_type",
                series: [{ key: "orders", label: "Orders", unit: "count" }],
                rows, metric_options: [{ key: "orders", unit: "count" }, { key: "revenue", unit: "MYR" }],
            },
            meta: {
                task: "7.11", widget_id: "service-types", widget_type: "bar", title: "Service type volumes",
                timezone: "Asia/Kuala_Lumpur", filters: { ...input, to_exclusive: input.to ?? null },
                generated_at: new Date().toISOString(),
            },
        };
    });
}
