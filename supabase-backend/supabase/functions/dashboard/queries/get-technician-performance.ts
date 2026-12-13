import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import type { DashboardRequest } from "../types.ts";

type PerformanceRow = {
    technician_id: string;
    name: string;
    active_jobs: number;
    completed_jobs: number;
    avg_duration_minutes: string | null;
    duration_samples: number;
    avg_rating: string | null;
    rating_samples: number;
};

export function getTechnicianPerformanceRows(tx: Transaction, { actor, input }: Pick<DashboardRequest, "actor" | "input">) {
    const from = typeof input.from === "string" ? new Date(input.from + "T00:00:00+08:00") : undefined;
    const to = typeof input.to === "string" ? new Date(input.to + "T00:00:00+08:00") : undefined;
    return tx.execute<PerformanceRow>(sql`
        with assignment_stats as (
            select a.technician_id,
                count(*) filter (where a.ended_at is null and a.status in ('assigned', 'in_progress'))::int as active_jobs,
                count(*) filter (where a.status = 'completed' and a.completed_at is not null
                    ${from ? sql`and a.completed_at >= ${from}` : sql``} ${to ? sql`and a.completed_at < ${to}` : sql``})::int as completed_jobs,
                avg(extract(epoch from a.completed_at - a.started_at) / 60) filter (
                    where a.status = 'completed' and a.started_at is not null and a.completed_at >= a.started_at
                    ${from ? sql`and a.completed_at >= ${from}` : sql``} ${to ? sql`and a.completed_at < ${to}` : sql``})::text as avg_duration_minutes,
                count(*) filter (where a.status = 'completed' and a.started_at is not null and a.completed_at >= a.started_at
                    ${from ? sql`and a.completed_at >= ${from}` : sql``} ${to ? sql`and a.completed_at < ${to}` : sql``})::int as duration_samples
            from company_service.assignments a
            join company_service.users assigned_user on assigned_user.id = a.technician_id
            join company_service.branches assigned_branch on assigned_branch.id = assigned_user.branch_id
            where assigned_branch.company_id = ${actor.company_id}
            group by a.technician_id
        ), rating_stats as (
            select r.technician_id, avg(f.score)::text as avg_rating, count(*)::int as rating_samples
            from company_service.customer_feedback f join company_service.orders o on o.id = f.order_id
            join company_service.branches b on b.id = o.branch_id
            join lateral (select technician_id from company_service.reports where order_id = o.id order by version desc limit 1) r on true
            where b.company_id = ${actor.company_id}
                ${from ? sql`and f.created_at >= ${from}` : sql``} ${to ? sql`and f.created_at < ${to}` : sql``}
            group by r.technician_id
        )
        select u.id as technician_id, u.name, coalesce(a.active_jobs, 0)::int as active_jobs,
            coalesce(a.completed_jobs, 0)::int as completed_jobs, a.avg_duration_minutes,
            coalesce(a.duration_samples, 0)::int as duration_samples, r.avg_rating,
            coalesce(r.rating_samples, 0)::int as rating_samples
        from company_service.users u join company_service.branches b on b.id = u.branch_id
        left join assignment_stats a on a.technician_id = u.id left join rating_stats r on r.technician_id = u.id
        where b.company_id = ${actor.company_id} and u.role = 'technician'
            ${input.branch_id ? sql`and u.branch_id = ${String(input.branch_id)}` : sql``}
            ${input.technician_id ? sql`and u.id = ${String(input.technician_id)}` : sql``}
            ${input.search ? sql`and false` : sql``}
        order by u.id
    `);
}
