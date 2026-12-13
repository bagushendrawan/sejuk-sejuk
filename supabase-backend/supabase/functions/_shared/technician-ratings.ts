import { sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "./company-branch-ids.ts";
import type { Transaction } from "./database.ts";
import type { customerFeedback } from "./schema.ts";

export function technicianRatings(
    tx: Transaction,
    companyId: string,
    technicianId: string,
) {
    return tx.execute<
        Pick<typeof customerFeedback.$inferSelect, "score" | "created_at">
    >(sql`
        select f.score, f.created_at from company_service.customer_feedback f
        join company_service.orders o on o.id = f.order_id
        join lateral (
            select technician_id from company_service.reports where order_id = o.id order by version desc limit 1
        ) r on true where o.branch_id in (${companyBranchIds(tx, companyId)}) and r.technician_id = ${technicianId}
    `);

}
