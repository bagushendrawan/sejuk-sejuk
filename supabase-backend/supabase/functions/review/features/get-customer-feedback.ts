import {
    assignments,
    customerFeedback,
    orders,
    reports,
} from "../../_shared/schema.ts";
import {
    and,
    count,
    eq,
    exists,
    getTableColumns,
    inArray,
    max,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { alias } from "npm:drizzle-orm@0.45.2/pg-core";
import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { ReviewRequest } from "../types.ts";

const reportVersions = alias(reports, "report_versions");

export async function getCustomerFeedback({ db, actor, input }: ReviewRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const visibleToTechnician = exists(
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

            const latestVersion = tx
                .select({ version: max(reportVersions.version) })
                .from(reportVersions)
                .where(eq(reportVersions.order_id, orders.id));

            const matchesTechnician = exists(
                tx
                    .select({ id: reports.id })
                    .from(reports)
                    .where(
                        and(
                            eq(reports.order_id, orders.id),
                            sql`${reports.version} = (${latestVersion})`,
                            actor.role === "technician"
                                ? eq(reports.technician_id, actor.id)
                                : undefined,
                            input.technician_id
                                ? eq(
                                      reports.technician_id,
                                      String(input.technician_id),
                                  )
                                : undefined,
                        ),
                    ),
            );

            const filters = and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                input.search ? sql`false` : undefined,
                input.branch_id
                    ? eq(orders.branch_id, String(input.branch_id))
                    : undefined,
                input.order_id
                    ? eq(orders.id, String(input.order_id))
                    : undefined,
                input.score
                    ? sql`${customerFeedback.score}::text = ${String(input.score)}`
                    : undefined,
                actor.role === "technician" ? visibleToTechnician : undefined,
                actor.role === "technician" || input.technician_id
                    ? matchesTechnician
                    : undefined,
            );

            const feedback = await tx
                .select(getTableColumns(customerFeedback))
                .from(orders)
                .innerJoin(
                    customerFeedback,
                    eq(customerFeedback.order_id, orders.id),
                )
                .where(filters)
                .orderBy(orders.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(orders)
                .innerJoin(
                    customerFeedback,
                    eq(customerFeedback.order_id, orders.id),
                )
                .where(filters);

            return { feedback, meta: { page, limit, total: total.value } };

        },
        { isolationLevel: "repeatable read" },
    );

}
