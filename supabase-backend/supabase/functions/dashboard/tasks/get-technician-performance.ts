import { getTechnicianPerformanceRows } from "../queries/get-technician-performance.ts";
import type { DashboardRequest } from "../types.ts";

export async function getTechnicianPerformance(request: DashboardRequest) {
    const { db, input } = request;
    return db.transaction(async tx => {
        const performance = await getTechnicianPerformanceRows(tx, request);
        const rows = performance.map(({ active_jobs: _, avg_duration_minutes, avg_rating, ...row }) => ({
            ...row,
            avg_duration_minutes: avg_duration_minutes === null ? null : Number(avg_duration_minutes),
            avg_rating: avg_rating === null ? null : Number(avg_rating),
        }));
        return {
            data: {
                category_key: "technician_id", label_key: "name",
                series: [{ key: "completed_jobs", label: "Completed jobs", unit: "count" }], rows,
                metric_options: [
                    { key: "completed_jobs", unit: "count" },
                    { key: "avg_duration_minutes", unit: "minutes" },
                    { key: "avg_rating", unit: "score_1_5" },
                ],
            },
            meta: {
                task: "7.5", widget_id: "technician-performance", widget_type: "bar", title: "Technician performance",
                timezone: "Asia/Kuala_Lumpur", filters: { ...input, to_exclusive: input.to ?? null },
                generated_at: new Date().toISOString(),
            },
        };
    });
}
