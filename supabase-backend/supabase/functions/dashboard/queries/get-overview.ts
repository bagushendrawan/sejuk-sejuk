import {
    and,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    lt,
    notExists,
    sql,
    sum,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import {
    managerReviews,
    orders,
    payments,
    reports,
} from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export async function getOverviewTotals(
    tx: Transaction,
    { actor, input }: Pick<DashboardRequest, "actor" | "input">,
) {
    const latestReport = tx
        .selectDistinctOn([reports.order_id], {
            id: reports.id,
            order_id: reports.order_id,
        })
        .from(reports)
        .orderBy(reports.order_id, desc(reports.version))
        .as("latest_report");

    const noReview = notExists(
        tx
            .select({ id: managerReviews.id })
            .from(managerReviews)
            .where(eq(managerReviews.report_id, latestReport.id)),
    );

    const from =
        typeof input.from === "string"
            ? new Date(input.from + "T00:00:00+08:00")
            : undefined;

    const to =
        typeof input.to === "string"
            ? new Date(input.to + "T00:00:00+08:00")
            : undefined;

    const companyOrders = and(
        inArray(orders.branch_id, companyBranchIds(tx, actor.company_id)),
        input.branch_id
            ? eq(orders.branch_id, String(input.branch_id))
            : undefined,
        input.search ? sql`false` : undefined,
    );

    const created = and(
        isNotNull(orders.created_at),
        from ? gte(orders.created_at, from) : undefined,
        to ? lt(orders.created_at, to) : undefined,
    );

    const completed = and(
        isNotNull(orders.completed_at),
        from ? gte(orders.completed_at, from) : undefined,
        to ? lt(orders.completed_at, to) : undefined,
    );

    const active = inArray(orders.status, [
        "new",
        "assigned",
        "in_progress",
        "postponed",
    ]);

    const pending = and(
        eq(orders.status, "job_done"),
        isNotNull(latestReport.id),
        noReview,
    );

    const [counts] = await tx
        .select({
            created: sql<number>`count(*) filter (where ${created})`.mapWith(
                Number,
            ),
            active: sql<number>`count(*) filter (where ${active})`.mapWith(
                Number,
            ),
            completed:
                sql<number>`count(*) filter (where ${completed})`.mapWith(
                    Number,
                ),
            pending: sql<number>`count(*) filter (where ${pending})`.mapWith(
                Number,
            ),
        })
        .from(orders)
        .leftJoin(latestReport, eq(latestReport.order_id, orders.id))
        .where(companyOrders);

    const [revenue] = await tx
        .select({ total: sum(payments.amount) })
        .from(payments)
        .innerJoin(reports, eq(reports.id, payments.report_id))
        .innerJoin(orders, eq(orders.id, reports.order_id))
        .where(
            and(
                companyOrders,
                from ? gte(payments.created_at, from) : undefined,
                to ? lt(payments.created_at, to) : undefined,
            ),
        );

    return {
        ...counts,
        revenue: Math.round(Number(revenue.total ?? 0) * 100) / 100,
    };

}
