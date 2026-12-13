import { and, eq, exists, inArray, isNull, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { assignments, orderVersions, orders } from "../../_shared/schema.ts";
import { getTechnicianPerformanceRows } from "../queries/get-technician-performance.ts";
import type { DashboardRequest } from "../types.ts";

export async function getTechnicianDashboard({
    db,
    actor,
    input,
}: DashboardRequest) {
    return db.transaction(
        async (tx) => {
            const [currentPerformance] = await getTechnicianPerformanceRows(
                tx,
                {
                    actor,
                    input: {
                        from: input.from,
                        to: input.to,
                        technician_id: actor.id,
                    },
                },
            );

            const performance = currentPerformance ?? {
                active_jobs: 0,
                completed_jobs: 0,
                avg_rating: null,
                avg_duration_minutes: null,
                rating_samples: 0,
                duration_samples: 0,
            };

            const activeAssignment = exists(
                tx
                    .select({ id: assignments.id })
                    .from(assignments)
                    .where(
                        and(
                            eq(assignments.order_id, orders.id),
                            eq(assignments.technician_id, actor.id),
                            isNull(assignments.ended_at),
                        ),
                    ),
            );

            const rows = await tx
                .select({
                    id: orders.id,
                    order_no: orders.order_no,
                    scheduled_at: orderVersions.scheduled_at,
                    status: orders.status,
                })
                .from(orders)
                .innerJoin(
                    orderVersions,
                    eq(orderVersions.id, orders.current_version_id),
                )
                .where(
                    and(
                        inArray(
                            orders.branch_id,
                            companyBranchIds(tx, actor.company_id),
                        ),
                        activeAssignment,
                        input.branch_id
                            ? eq(orders.branch_id, String(input.branch_id))
                            : undefined,
                        input.search ? sql`false` : undefined,
                        inArray(orders.status, ["assigned", "in_progress"]),
                    ),
                )
                .orderBy(
                    sql`case when ${orders.status} = 'in_progress' then 0 else 1 end`,
                    sql`${orderVersions.scheduled_at} asc nulls last`,
                    orders.id,
                );

            return {
                data: {
                    cards: [
                        {
                            key: "active_jobs",
                            label: "Active jobs",
                            value: performance.active_jobs,
                            unit: "count",
                        },
                        {
                            key: "completed_jobs",
                            label: "Completed jobs",
                            value: performance.completed_jobs,
                            unit: "count",
                        },
                        {
                            key: "avg_rating",
                            label: "Average rating",
                            value:
                                performance.avg_rating === null
                                    ? null
                                    : Number(performance.avg_rating),
                            unit: "score_1_5",
                        },
                        {
                            key: "avg_duration",
                            label: "Average duration",
                            value:
                                performance.avg_duration_minutes === null
                                    ? null
                                    : Number(performance.avg_duration_minutes),
                            unit: "minutes",
                        },
                    ],
                    rating_samples: performance.rating_samples,
                    duration_samples: performance.duration_samples,
                    columns: [
                        { key: "order_no", label: "Order" },
                        { key: "scheduled_at", label: "Scheduled" },
                        { key: "status", label: "Status" },
                    ],
                    rows,
                },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
