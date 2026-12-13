import { getOverviewTotals } from "../queries/get-overview.ts";
import type { DashboardRequest } from "../types.ts";

export async function getDashboardOverview(request: DashboardRequest) {
    const { db, input } = request;

    return db.transaction(
        async (tx) => {
            const totals = await getOverviewTotals(tx, request);

            return {
                data: {
                    cards: [
                        {
                            key: "orders_created",
                            label: "Orders created",
                            value: totals.created,
                            unit: "count",
                            basis: "period",
                        },
                        {
                            key: "active_orders",
                            label: "Active orders",
                            value: totals.active,
                            unit: "count",
                            basis: "snapshot",
                        },
                        {
                            key: "completed_orders",
                            label: "Orders completed",
                            value: totals.completed,
                            unit: "count",
                            basis: "period",
                        },
                        {
                            key: "revenue",
                            label: "Payments received",
                            value: totals.revenue,
                            unit: "MYR",
                            basis: "period",
                        },
                        {
                            key: "pending_reviews",
                            label: "Pending reviews",
                            value: totals.pending,
                            unit: "count",
                            basis: "snapshot",
                        },
                    ],
                },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
