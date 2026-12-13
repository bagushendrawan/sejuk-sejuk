import {
    and,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    isNull,
    lt,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import {
    assignments,
    branches,
    customerFeedback,
    orders,
    reports,
    users,
} from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export function getTechnicianPerformanceRows(
    tx: Transaction,
    { actor, input }: Pick<DashboardRequest, "actor" | "input">,
) {
    const from =
        typeof input.from === "string"
            ? new Date(input.from + "T00:00:00+08:00")
            : undefined;

    const to =
        typeof input.to === "string"
            ? new Date(input.to + "T00:00:00+08:00")
            : undefined;

    const completed = and(
        eq(assignments.status, "completed"),
        isNotNull(assignments.completed_at),
        from ? gte(assignments.completed_at, from) : undefined,
        to ? lt(assignments.completed_at, to) : undefined,
    );

    const duration = and(
        completed,
        isNotNull(assignments.started_at),
        gte(assignments.completed_at, assignments.started_at),
    );

    const assignmentStats = tx
        .select({
            technician_id: assignments.technician_id,
            active_jobs:
                sql<number>`count(*) filter (where ${isNull(assignments.ended_at)} and ${inArray(assignments.status, ["assigned", "in_progress"])})::int`
                    .mapWith(Number)
                    .as("active_jobs"),
            completed_jobs:
                sql<number>`count(*) filter (where ${completed})::int`
                    .mapWith(Number)
                    .as("completed_jobs"),
            avg_duration_minutes: sql<
                string | null
            >`avg(extract(epoch from ${assignments.completed_at} - ${assignments.started_at}) / 60) filter (where ${duration})::text`.as(
                "avg_duration_minutes",
            ),
            duration_samples:
                sql<number>`count(*) filter (where ${duration})::int`
                    .mapWith(Number)
                    .as("duration_samples"),
        })
        .from(assignments)
        .innerJoin(users, eq(users.id, assignments.technician_id))
        .where(inArray(users.branch_id, companyBranchIds(tx, actor.company_id)))
        .groupBy(assignments.technician_id)
        .as("assignment_stats");

    const latest = tx
        .selectDistinctOn([reports.order_id], {
            order_id: reports.order_id,
            technician_id: reports.technician_id,
        })
        .from(reports)
        .orderBy(reports.order_id, desc(reports.version))
        .as("latest_report");

    const ratingStats = tx
        .select({
            technician_id: latest.technician_id,
            avg_rating: sql<
                string | null
            >`avg(${customerFeedback.score})::text`.as("avg_rating"),
            rating_samples: sql<number>`count(*)::int`
                .mapWith(Number)
                .as("rating_samples"),
        })
        .from(customerFeedback)
        .innerJoin(orders, eq(orders.id, customerFeedback.order_id))
        .innerJoin(latest, eq(latest.order_id, orders.id))
        .where(
            and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                from ? gte(customerFeedback.created_at, from) : undefined,
                to ? lt(customerFeedback.created_at, to) : undefined,
            ),
        )
        .groupBy(latest.technician_id)
        .as("rating_stats");

    return tx
        .select({
            technician_id: users.id,
            name: users.name,
            active_jobs:
                sql<number>`coalesce(${assignmentStats.active_jobs}, 0)::int`.mapWith(
                    Number,
                ),
            completed_jobs:
                sql<number>`coalesce(${assignmentStats.completed_jobs}, 0)::int`.mapWith(
                    Number,
                ),
            avg_duration_minutes: assignmentStats.avg_duration_minutes,
            duration_samples:
                sql<number>`coalesce(${assignmentStats.duration_samples}, 0)::int`.mapWith(
                    Number,
                ),
            avg_rating: ratingStats.avg_rating,
            rating_samples:
                sql<number>`coalesce(${ratingStats.rating_samples}, 0)::int`.mapWith(
                    Number,
                ),
        })
        .from(users)
        .innerJoin(branches, eq(branches.id, users.branch_id))
        .leftJoin(assignmentStats, eq(assignmentStats.technician_id, users.id))
        .leftJoin(ratingStats, eq(ratingStats.technician_id, users.id))
        .where(
            and(
                eq(branches.company_id, actor.company_id),
                eq(users.role, "technician"),
                input.branch_id
                    ? eq(users.branch_id, String(input.branch_id))
                    : undefined,
                input.technician_id
                    ? eq(users.id, String(input.technician_id))
                    : undefined,
                input.search ? sql`false` : undefined,
            ),
        )
        .orderBy(users.id);

}
