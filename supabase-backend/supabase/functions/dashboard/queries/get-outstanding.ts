import { and, desc, eq, inArray, ne, sql, sum } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import { branches, orders, payments, reports } from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export function getOutstandingRows(
    tx: Transaction,
    { actor, input }: Pick<DashboardRequest, "actor" | "input">,
) {
    const latest = tx
        .selectDistinctOn([reports.order_id], {
            id: reports.id,
            order_id: reports.order_id,
            final_amount: reports.final_amount,
        })
        .from(reports)
        .innerJoin(orders, eq(orders.id, reports.order_id))
        .where(
            inArray(orders.branch_id, companyBranchIds(tx, actor.company_id)),
        )
        .orderBy(reports.order_id, desc(reports.version))
        .as("latest_reports");

    const paid = tx
        .select({
            order_id: reports.order_id,
            amount: sum(payments.amount).as("amount"),
        })
        .from(payments)
        .innerJoin(reports, eq(reports.id, payments.report_id))
        .innerJoin(orders, eq(orders.id, reports.order_id))
        .where(
            inArray(orders.branch_id, companyBranchIds(tx, actor.company_id)),
        )
        .groupBy(reports.order_id)
        .as("paid");

    return tx
        .select({
            branch_id: branches.id,
            name: branches.name,
            unpaid_balance: sql<string>`coalesce(sum(${latest.final_amount}) filter (where coalesce(${paid.amount}, 0) = 0 and ${latest.final_amount} > 0), 0)::text`,
            partial_balance: sql<string>`coalesce(sum(${latest.final_amount} - ${paid.amount}) filter (where ${latest.id} is not null and ${paid.amount} > 0 and ${paid.amount} < ${latest.final_amount}), 0)::text`,
            unpaid_count:
                sql<number>`count(${latest.id}) filter (where coalesce(${paid.amount}, 0) = 0 and coalesce(${paid.amount}, 0) < ${latest.final_amount})::int`.mapWith(
                    Number,
                ),
            partial_count:
                sql<number>`count(${latest.id}) filter (where ${paid.amount} > 0 and ${paid.amount} < ${latest.final_amount})::int`.mapWith(
                    Number,
                ),
            paid_count:
                sql<number>`count(${latest.id}) filter (where coalesce(${paid.amount}, 0) = ${latest.final_amount})::int`.mapWith(
                    Number,
                ),
            overpaid_count:
                sql<number>`count(${latest.id}) filter (where coalesce(${paid.amount}, 0) > ${latest.final_amount})::int`.mapWith(
                    Number,
                ),
        })
        .from(branches)
        .leftJoin(
            orders,
            and(
                eq(orders.branch_id, branches.id),
                ne(orders.status, "cancelled"),
                input.search ? sql`false` : undefined,
            ),
        )
        .leftJoin(latest, eq(latest.order_id, orders.id))
        .leftJoin(paid, eq(paid.order_id, orders.id))
        .where(
            and(
                eq(branches.company_id, actor.company_id),
                input.branch_id
                    ? eq(branches.id, String(input.branch_id))
                    : undefined,
            ),
        )
        .groupBy(branches.id, branches.name)
        .orderBy(branches.id);

}
