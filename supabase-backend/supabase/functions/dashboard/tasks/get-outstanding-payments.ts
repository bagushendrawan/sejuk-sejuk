import { HttpError } from "../../_shared/http-error.ts";
import { getOutstandingRows } from "../queries/get-outstanding.ts";
import type { DashboardRequest } from "../types.ts";

export async function getOutstandingPayments(request: DashboardRequest) {
    const { db, input } = request;
    const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    if (input.as_of && input.as_of !== today) throw new HttpError(400, "Only current balance supported");
    return db.transaction(async tx => {
        const balances = await getOutstandingRows(tx, request);
        const rows = balances.map(row => ({
            ...row, unpaid_balance: Number(row.unpaid_balance), partial_balance: Number(row.partial_balance),
        }));
        const totalCents = rows.reduce((sum, row) => sum + Math.round(row.unpaid_balance * 100) + Math.round(row.partial_balance * 100), 0);
        return {
            data: {
                category_key: "branch_id", label_key: "name",
                series: [
                    { key: "unpaid_balance", label: "Unpaid order balance" },
                    { key: "partial_balance", label: "Partially paid order balance" },
                ],
                rows, total_outstanding: totalCents / 100, unit: "MYR",
            },
            meta: {
                task: "7.8", widget_id: "outstanding", widget_type: "stacked_bar", title: "Outstanding payment balances",
                timezone: "Asia/Kuala_Lumpur", filters: { ...input, to_exclusive: input.to ?? null },
                generated_at: new Date().toISOString(),
            },
        };
    });
}
