import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments,
    orders,
    orderVersions,
    reports,
    managerReviews,
    customerFeedback,
} from "../../_shared/schema.ts";
import {
    and,
    count,
    desc,
    eq,
    exists,
    getTableColumns,
    gte,
    inArray,
    lt,
    max,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { alias } from "npm:drizzle-orm@0.45.2/pg-core";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { ReportRequest } from "../types.ts";

const reportVersions = alias(reports, "report_versions");

export async function getReports({ db, actor, input }: ReportRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const latestVersion = tx
                .select({ version: max(reportVersions.version) })
                .from(reportVersions)
                .where(eq(reportVersions.order_id, orders.id));

            const visibleAssignment = exists(
                tx
                    .select({ id: assignments.id })
                    .from(assignments)
                    .where(
                        and(
                            eq(assignments.order_id, orders.id),
                            eq(assignments.technician_id, actor.id),
                        ),
                    ),
            );

            const filters = and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                input.branch_id
                    ? eq(orders.branch_id, String(input.branch_id))
                    : undefined,
                input.search ? sql`false` : undefined,
                actor.role === "technician"
                    ? and(
                          visibleAssignment,
                          eq(reports.technician_id, actor.id),
                      )
                    : undefined,
                input.technician_id
                    ? eq(reports.technician_id, String(input.technician_id))
                    : undefined,
                input.latest_only === "false"
                    ? undefined
                    : sql`${reports.version} = (${latestVersion})`,
                typeof input.from === "string"
                    ? gte(
                          reports.submitted_at,
                          new Date(input.from + "T00:00:00+08:00"),
                      )
                    : undefined,
                typeof input.to === "string"
                    ? lt(
                          reports.submitted_at,
                          new Date(input.to + "T00:00:00+08:00"),
                      )
                    : undefined,
            );

            const result = await tx
                .select({
                    ...getTableColumns(reports),
                    order_no: orders.order_no,
                    service_type: orderVersions.service_type,
                    customer_name: orderVersions.customer_name,
                    manager_remarks: sql<
                        string | null
                    >`(select ${managerReviews.remarks} from ${managerReviews} where ${managerReviews.report_id} = ${reports.id} order by ${managerReviews.created_at} desc limit 1)`,
                    feedback_score: customerFeedback.score,
                    feedback_remarks: customerFeedback.remarks,
                })
                .from(orders)
                .innerJoin(reports, eq(reports.order_id, orders.id))
                .innerJoin(
                    orderVersions,
                    eq(reports.order_version_id, orderVersions.id),
                )
                .leftJoin(
                    customerFeedback,
                    eq(customerFeedback.order_id, orders.id),
                )
                .where(filters)
                .orderBy(orders.id, desc(reports.version))
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(orders)
                .innerJoin(reports, eq(reports.order_id, orders.id))
                .where(filters);

            return {
                reports: result,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
