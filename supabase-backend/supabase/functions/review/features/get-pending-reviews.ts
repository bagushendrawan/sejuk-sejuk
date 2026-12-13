import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    managerReviews,
    orders,
    orderVersions,
    reports,
} from "../../_shared/schema.ts";
import {
    and,
    asc,
    count,
    desc,
    eq,
    getTableColumns,
    gte,
    inArray,
    lt,
    notExists,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { ReviewRequest } from "../types.ts";

export async function getPendingReviews({ db, actor, input }: ReviewRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const latest = tx
                .selectDistinctOn([reports.order_id], getTableColumns(reports))
                .from(reports)
                .orderBy(reports.order_id, desc(reports.version))
                .as("latest_report");

            const filters = and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                eq(orders.status, "job_done"),
                input.branch_id
                    ? eq(orders.branch_id, String(input.branch_id))
                    : undefined,
                input.search ? sql`false` : undefined,
                typeof input.from === "string"
                    ? gte(
                          latest.submitted_at,
                          new Date(input.from + "T00:00:00+08:00"),
                      )
                    : undefined,
                typeof input.to === "string"
                    ? lt(
                          latest.submitted_at,
                          new Date(input.to + "T00:00:00+08:00"),
                      )
                    : undefined,
                notExists(
                    tx
                        .select({ id: managerReviews.id })
                        .from(managerReviews)
                        .where(eq(managerReviews.report_id, latest.id)),
                ),
            );

            const pending = await tx
                .select({
                    ...getTableColumns(reports),
                    order_no: orders.order_no,
                    service_type: orderVersions.service_type,
                    customer_name: orderVersions.customer_name,
                })
                .from(orders)
                .innerJoin(latest, eq(latest.order_id, orders.id))
                .innerJoin(reports, eq(reports.id, latest.id))
                .innerJoin(
                    orderVersions,
                    eq(orderVersions.id, reports.order_version_id),
                )
                .where(filters)
                .orderBy(asc(latest.submitted_at), orders.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(orders)
                .innerJoin(latest, eq(latest.order_id, orders.id))
                .where(filters);

            return {
                reports: pending,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
