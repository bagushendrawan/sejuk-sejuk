import { and, eq, gte, inArray, lt, sql, sum } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import {
    orders,
    orderVersions,
    payments,
    reports,
} from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export function getServiceTypeRows(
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

    const paid = tx
        .select({
            order_id: reports.order_id,
            amount: sum(payments.amount).as("amount"),
        })
        .from(payments)
        .innerJoin(reports, eq(reports.id, payments.report_id))
        .innerJoin(orders, eq(orders.id, reports.order_id))
        .where(
            and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                from ? gte(payments.created_at, from) : undefined,
                to ? lt(payments.created_at, to) : undefined,
            ),
        )
        .groupBy(reports.order_id)
        .as("paid");

    const created =
        and(
            from ? gte(orders.created_at, from) : undefined,
            to ? lt(orders.created_at, to) : undefined,
        ) ?? sql`true`;

    return tx
        .select({
            service_type: orderVersions.service_type,
            orders: sql<number>`count(${orders.id}) filter (where ${created})::int`.mapWith(
                Number,
            ),
            revenue: sql<string>`coalesce(sum(${paid.amount}), 0)::text`,
        })
        .from(orders)
        .innerJoin(
            orderVersions,
            eq(orderVersions.id, orders.current_version_id),
        )
        .leftJoin(paid, eq(paid.order_id, orders.id))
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
            ),
        )
        .groupBy(orderVersions.service_type)
        .orderBy(sql`min(${orders.id})`);

}
