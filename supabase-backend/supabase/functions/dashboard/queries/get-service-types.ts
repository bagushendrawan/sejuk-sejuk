import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import type { DashboardRequest } from "../types.ts";

type ServiceTypeRow = { service_type: string; orders: number; revenue: string };

export function getServiceTypeRows(tx: Transaction, { actor, input }: Pick<DashboardRequest, "actor" | "input">) {
    const from = typeof input.from === "string" ? new Date(input.from + "T00:00:00+08:00") : undefined;
    const to = typeof input.to === "string" ? new Date(input.to + "T00:00:00+08:00") : undefined;
    return tx.execute<ServiceTypeRow>(sql`
        with paid as (
            select r.order_id, sum(p.amount) as amount
            from company_service.payments p join company_service.reports r on r.id = p.report_id
            join company_service.orders o on o.id = r.order_id join company_service.branches b on b.id = o.branch_id
            where b.company_id = ${actor.company_id}
                ${from ? sql`and p.created_at >= ${from}` : sql``} ${to ? sql`and p.created_at < ${to}` : sql``}
            group by r.order_id
        )
        select v.service_type,
            count(o.id) filter (where true ${from ? sql`and o.created_at >= ${from}` : sql``} ${to ? sql`and o.created_at < ${to}` : sql``})::int as orders,
            coalesce(sum(p.amount), 0)::text as revenue
        from company_service.orders o join company_service.branches b on b.id = o.branch_id
        join company_service.order_versions v on v.id = o.current_version_id
        left join paid p on p.order_id = o.id
        where b.company_id = ${actor.company_id}
            ${input.branch_id ? sql`and o.branch_id = ${String(input.branch_id)}` : sql``}
            ${input.search ? sql`and false` : sql``}
        group by v.service_type order by min(o.id)
    `);
}
