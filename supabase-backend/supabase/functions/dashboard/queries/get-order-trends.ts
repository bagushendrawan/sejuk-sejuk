import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import type { DashboardRequest } from "../types.ts";

type TrendRow = { period: string; created: number; completed: number };

export function getTrendRows(tx: Transaction, { actor, input }: Pick<DashboardRequest, "actor" | "input">, granularity: "day" | "month") {
    const from = typeof input.from === "string" ? new Date(input.from + "T00:00:00+08:00") : undefined;
    const to = typeof input.to === "string" ? new Date(input.to + "T00:00:00+08:00") : undefined;
    const format = granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";
    return tx.execute<TrendRow>(sql`
        with events as (
            select o.created_at as occurred_at, 'created'::text as kind
            from company_service.orders o join company_service.branches b on b.id = o.branch_id
            where b.company_id = ${actor.company_id}
                ${input.branch_id ? sql`and o.branch_id = ${String(input.branch_id)}` : sql``}
                ${input.search ? sql`and false` : sql``}
            union all
            select o.completed_at as occurred_at, 'completed'::text as kind
            from company_service.orders o join company_service.branches b on b.id = o.branch_id
            where b.company_id = ${actor.company_id} and o.completed_at is not null
                ${input.branch_id ? sql`and o.branch_id = ${String(input.branch_id)}` : sql``}
                ${input.search ? sql`and false` : sql``}
        )
        select to_char(occurred_at at time zone 'Asia/Kuala_Lumpur', ${format}) as period,
            count(*) filter (where kind = 'created')::int as created,
            count(*) filter (where kind = 'completed')::int as completed
        from events where occurred_at is not null
            ${from ? sql`and occurred_at >= ${from}` : sql``}
            ${to ? sql`and occurred_at < ${to}` : sql``}
        group by 1
    `);
}
