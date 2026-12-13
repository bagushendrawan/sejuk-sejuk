import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import type { DashboardRequest } from "../types.ts";

export const MAX_MAP_POINTS = 1000;
type PointRow = {
    valid_count: number;
    missing_count: number;
    kind: "branch" | "order" | null;
    id: string | null;
    label: string | null;
    status: string | null;
    latitude: number | null;
    longitude: number | null;
};

export function getGeographyPoints(tx: Transaction, { actor, input }: Pick<DashboardRequest, "actor" | "input">) {
    const from = typeof input.from === "string" ? new Date(input.from + "T00:00:00+08:00") : undefined;
    const to = typeof input.to === "string" ? new Date(input.to + "T00:00:00+08:00") : undefined;
    return tx.execute<PointRow>(sql`
        with points as (
            select 0 as rank, 'branch'::text as kind, b.id, b.name as label, null::text as status, b.latitude, b.longitude
            from company_service.branches b where b.company_id = ${actor.company_id}
                ${input.branch_id ? sql`and b.id = ${String(input.branch_id)}` : sql``}
            union all
            select 1 as rank, 'order'::text as kind, o.id, null::text as label, o.status::text as status, v.latitude, v.longitude
            from company_service.orders o join company_service.branches b on b.id = o.branch_id
            join company_service.order_versions v on v.id = o.current_version_id
            where b.company_id = ${actor.company_id}
                ${input.branch_id ? sql`and o.branch_id = ${String(input.branch_id)}` : sql``}
                ${input.search ? sql`and false` : sql``}
                ${input.status ? sql`and o.status::text = ${String(input.status)}` : sql``}
                ${input.active === "true" ? sql`and o.status in ('new', 'assigned', 'in_progress', 'postponed')` : sql`
                    ${from ? sql`and o.created_at >= ${from}` : sql``}
                    ${to ? sql`and o.created_at < ${to}` : sql``}`}
        ), totals as (
            select count(*) filter (where latitude is not null and longitude is not null)::int as valid_count,
                   count(*) filter (where latitude is null or longitude is null)::int as missing_count
            from points
        )
        select totals.valid_count, totals.missing_count, selected.kind, selected.id, selected.label,
               selected.status, selected.latitude, selected.longitude
        from totals left join lateral (
            select * from points where latitude is not null and longitude is not null
            order by rank, id limit ${MAX_MAP_POINTS}
        ) selected on true order by selected.rank, selected.id
    `);
}
