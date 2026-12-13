import { managerReviews, orders, reports } from "../../_shared/schema.ts";
import {
    and,
    count,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    lt,
    or,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { DashboardRequest } from "../types.ts";

const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;

export async function getReviewStatistics({
    db,
    actor,
    input,
}: DashboardRequest) {
    return db.transaction(async (tx) => {
        const latestReport = tx
            .selectDistinctOn([reports.order_id], {
                id: reports.id,
                order_id: reports.order_id,
                submitted_at: reports.submitted_at,
            })
            .from(reports)
            .orderBy(reports.order_id, desc(reports.version))
            .as("latest_report");

        const latestReview = tx
            .selectDistinctOn([managerReviews.report_id], {
                report_id: managerReviews.report_id,
                status: managerReviews.status,
            })
            .from(managerReviews)
            .orderBy(managerReviews.report_id, desc(managerReviews.created_at))
            .as("latest_review");

        const status = sql<string>`coalesce(${latestReview.status}, 'pending')`;

        const counts = await tx
            .select({ status, total: count() })
            .from(orders)
            .innerJoin(latestReport, eq(latestReport.order_id, orders.id))
            .leftJoin(latestReview, eq(latestReview.report_id, latestReport.id))
            .where(
                and(
                    inArray(
                        orders.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                    input.branch_id
                        ? eq(orders.branch_id, String(input.branch_id))
                        : undefined,
                    input.search ? sql`false` : undefined,
                    typeof input.from === "string"
                        ? gte(
                              latestReport.submitted_at,
                              new Date(input.from + "T00:00:00+08:00"),
                          )
                        : undefined,
                    typeof input.to === "string"
                        ? lt(
                              latestReport.submitted_at,
                              new Date(input.to + "T00:00:00+08:00"),
                          )
                        : undefined,
                    or(
                        isNotNull(latestReview.status),
                        eq(orders.status, "job_done"),
                    ),
                ),
            )
            .groupBy(status);

        const slices = REVIEW_STATUSES.map((value) => ({
            key: value,
            label: value[0].toUpperCase() + value.slice(1),
            value: counts.find((row) => row.status === value)?.total ?? 0,
        }));

        const total = counts.reduce((sum, row) => sum + row.total, 0);

        return {
            data: { slices, total, unit: "count" },
        };

    });

}
