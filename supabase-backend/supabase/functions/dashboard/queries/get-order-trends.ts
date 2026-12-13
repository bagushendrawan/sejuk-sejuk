import {
    and,
    eq,
    gte,
    inArray,
    isNotNull,
    lt,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import { orders } from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export function getTrendRows(
    tx: Transaction,
    { actor, input }: Pick<DashboardRequest, "actor" | "input">,
    granularity: "day" | "month",
) {
    const from =
        typeof input.from === "string"
            ? new Date(input.from + "T00:00:00+08:00")
            : undefined;

    const to =
        typeof input.to === "string"
            ? new Date(input.to + "T00:00:00+08:00")
            : undefined;

    const format = granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";

    const companyOrders = and(
        inArray(orders.branch_id, companyBranchIds(tx, actor.company_id)),
        input.branch_id
            ? eq(orders.branch_id, String(input.branch_id))
            : undefined,
        input.search ? sql`false` : undefined,
    );

    const events = tx
        .select({
            occurred_at: sql<Date | null>`${orders.created_at}`.as(
                "occurred_at",
            ),
            kind: sql<string>`'created'::text`.as("kind"),
        })
        .from(orders)
        .where(companyOrders)
        .unionAll(
            tx
                .select({
                    occurred_at: sql<Date | null>`${orders.completed_at}`.as(
                        "occurred_at",
                    ),
                    kind: sql<string>`'completed'::text`.as("kind"),
                })
                .from(orders)
                .where(and(companyOrders, isNotNull(orders.completed_at))),
        )
        .as("events");

    const period = sql<string>`to_char(${events.occurred_at} at time zone 'Asia/Kuala_Lumpur', ${format})`;

    return tx
        .select({
            period,
            created:
                sql<number>`count(*) filter (where ${events.kind} = 'created')::int`.mapWith(
                    Number,
                ),
            completed:
                sql<number>`count(*) filter (where ${events.kind} = 'completed')::int`.mapWith(
                    Number,
                ),
        })
        .from(events)
        .where(
            and(
                isNotNull(events.occurred_at),
                from ? gte(events.occurred_at, from) : undefined,
                to ? lt(events.occurred_at, to) : undefined,
            ),
        )
        .groupBy(sql`1`);

}
