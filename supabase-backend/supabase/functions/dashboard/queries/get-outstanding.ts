import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import type { DashboardRequest } from "../types.ts";

type OutstandingRow = {
    branch_id: string;
    name: string;
    unpaid_balance: string;
    partial_balance: string;
    unpaid_count: number;
    partial_count: number;
    paid_count: number;
    overpaid_count: number;
};

export function getOutstandingRows(tx: Transaction, { actor, input }: Pick<DashboardRequest, "actor" | "input">) {
    return tx.execute<OutstandingRow>(sql`
        with latest_reports as (
            select distinct on (r.order_id) r.id, r.order_id, r.final_amount
            from company_service.reports r join company_service.orders o on o.id = r.order_id
            join company_service.branches b on b.id = o.branch_id
            where b.company_id = ${actor.company_id} order by r.order_id, r.version desc
        ), paid as (
            select r.order_id, sum(p.amount) as amount
            from company_service.payments p join company_service.reports r on r.id = p.report_id
            join company_service.orders o on o.id = r.order_id join company_service.branches b on b.id = o.branch_id
            where b.company_id = ${actor.company_id}
            group by r.order_id
        )
        select b.id as branch_id, b.name,
            coalesce(sum(r.final_amount) filter (where coalesce(p.amount, 0) = 0 and r.final_amount > 0), 0)::text as unpaid_balance,
            coalesce(sum(r.final_amount - p.amount) filter (where r.id is not null and p.amount > 0 and p.amount < r.final_amount), 0)::text as partial_balance,
            count(r.id) filter (where coalesce(p.amount, 0) = 0 and coalesce(p.amount, 0) < r.final_amount)::int as unpaid_count,
            count(r.id) filter (where p.amount > 0 and p.amount < r.final_amount)::int as partial_count,
            count(r.id) filter (where coalesce(p.amount, 0) = r.final_amount)::int as paid_count,
            count(r.id) filter (where coalesce(p.amount, 0) > r.final_amount)::int as overpaid_count
        from company_service.branches b
        left join company_service.orders o on o.branch_id = b.id and o.status <> 'cancelled'
            ${input.search ? sql`and false` : sql``}
        left join latest_reports r on r.order_id = o.id
        left join paid p on p.order_id = o.id
        where b.company_id = ${actor.company_id}
            ${input.branch_id ? sql`and b.id = ${String(input.branch_id)}` : sql``}
        group by b.id, b.name order by b.id
    `);
}
