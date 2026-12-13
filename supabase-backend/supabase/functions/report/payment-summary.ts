import { desc, eq, sum } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../_shared/database.ts";
import { payments, reports } from "../_shared/schema.ts";

export async function paymentSummary(tx: Transaction, orderId: string) {
    const [latest] = await tx
        .select({ final_amount: reports.final_amount })
        .from(reports)
        .where(eq(reports.order_id, orderId))
        .orderBy(desc(reports.version))
        .limit(1);

    const [totals] = await tx
        .select({ paid: sum(payments.amount) })
        .from(payments)
        .innerJoin(reports, eq(reports.id, payments.report_id))
        .where(eq(reports.order_id, orderId));

    const paid = Math.round(Number(totals.paid ?? 0) * 100);

    const due = latest ? Math.round(Number(latest.final_amount) * 100) : null;

    return {
        final_amount: due === null ? null : due / 100,
        total_paid: paid / 100,
        outstanding: due === null ? null : Math.max(due - paid, 0) / 100,
        overpaid: due === null ? null : Math.max(paid - due, 0) / 100,
        currency: "MYR",
    };

}
