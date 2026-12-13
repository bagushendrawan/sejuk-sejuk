import {
    customerFeedback as customerFeedbackTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import { and, count, eq, gte, inArray, lt, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { DashboardRequest } from "../types.ts";

export async function getCustomerSatisfaction({
    db,
    actor,
    input,
}: DashboardRequest) {
    return db.transaction(async (tx) => {
        const scores = await tx
            .select({ score: customerFeedbackTable.score, total: count() })
            .from(customerFeedbackTable)
            .innerJoin(
                ordersTable,
                eq(ordersTable.id, customerFeedbackTable.order_id),
            )
            .where(
                and(
                    inArray(
                        ordersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                    input.branch_id
                        ? eq(ordersTable.branch_id, String(input.branch_id))
                        : undefined,
                    input.search ? sql`false` : undefined,
                    typeof input.from === "string"
                        ? gte(
                              customerFeedbackTable.created_at,
                              new Date(input.from + "T00:00:00+08:00"),
                          )
                        : undefined,
                    typeof input.to === "string"
                        ? lt(
                              customerFeedbackTable.created_at,
                              new Date(input.to + "T00:00:00+08:00"),
                          )
                        : undefined,
                ),
            )
            .groupBy(customerFeedbackTable.score);

        const bins = [1, 2, 3, 4, 5].map((score) => ({
            score,
            lower: score - 0.5,
            upper_exclusive: score + 0.5,
            count: scores.find((value) => value.score === score)?.total ?? 0,
        }));

        const responseCount = scores.reduce(
            (total, item) => total + item.total,
            0,
        );

        const scoreTotal = scores.reduce(
            (total, item) => total + item.score * item.total,
            0,
        );

        return {
            data: {
                bins,
                mean: responseCount ? scoreTotal / responseCount : null,
                response_count: responseCount,
                x_unit: "score",
                y_unit: "count",
            },
        };

    });

}
