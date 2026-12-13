import {
    and,
    eq,
    gte,
    inArray,
    isNotNull,
    isNull,
    lt,
    or,
    sql,
} from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../../_shared/database.ts";
import { branches, orders, orderVersions } from "../../_shared/schema.ts";
import type { DashboardRequest } from "../types.ts";

export const MAX_MAP_POINTS = 1000;

export function getGeographyPoints(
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

    const points = tx.$with("points").as(
        tx
            .select({
                rank: sql<number>`0`.as("rank"),
                kind: sql<string>`'branch'::text`.as("kind"),
                id: branches.id,
                label: branches.name,
                status: sql<string | null>`null::text`.as("status"),
                latitude: branches.latitude,
                longitude: branches.longitude,
                address: branches.address,
                customer_name: sql<string | null>`null::text`.as(
                    "customer_name",
                ),
                service_type: sql<string | null>`null::text`.as("service_type"),
                scheduled_at: sql<Date | null>`null::timestamptz`.as(
                    "scheduled_at",
                ),
                quoted_price: sql<string | null>`null::numeric`.as(
                    "quoted_price",
                ),
            })
            .from(branches)
            .where(
                and(
                    eq(branches.company_id, actor.company_id),
                    input.branch_id
                        ? eq(branches.id, String(input.branch_id))
                        : undefined,
                ),
            )
            .unionAll(
                tx
                    .select({
                        rank: sql<number>`1`.as("rank"),
                        kind: sql<string>`'order'::text`.as("kind"),
                        id: orders.id,
                        label: orders.order_no,
                        status: sql<string | null>`${orders.status}::text`.as(
                            "status",
                        ),
                        latitude: orderVersions.latitude,
                        longitude: orderVersions.longitude,
                        address: orderVersions.service_address,
                        customer_name: sql<
                            string | null
                        >`${orderVersions.customer_name}`.as("customer_name"),
                        service_type: sql<
                            string | null
                        >`${orderVersions.service_type}`.as("service_type"),
                        scheduled_at: orderVersions.scheduled_at,
                        quoted_price: sql<
                            string | null
                        >`${orderVersions.quoted_price}`.as("quoted_price"),
                    })
                    .from(orders)
                    .innerJoin(branches, eq(branches.id, orders.branch_id))
                    .innerJoin(
                        orderVersions,
                        eq(orderVersions.id, orders.current_version_id),
                    )
                    .where(
                        and(
                            eq(branches.company_id, actor.company_id),
                            input.branch_id
                                ? eq(orders.branch_id, String(input.branch_id))
                                : undefined,
                            input.search ? sql`false` : undefined,
                            input.status
                                ? sql`${orders.status}::text = ${String(input.status)}`
                                : undefined,
                            input.active === "true"
                                ? inArray(orders.status, [
                                      "new",
                                      "assigned",
                                      "in_progress",
                                      "postponed",
                                  ])
                                : undefined,
                            input.active !== "true" && from
                                ? gte(orders.created_at, from)
                                : undefined,
                            input.active !== "true" && to
                                ? lt(orders.created_at, to)
                                : undefined,
                        ),
                    ),
            ),
    );

    const totals = tx.$with("totals").as(
        tx
            .select({
                valid_count:
                    sql<number>`count(*) filter (where ${isNotNull(points.latitude)} and ${isNotNull(points.longitude)})::int`
                        .mapWith(Number)
                        .as("valid_count"),
                missing_count:
                    sql<number>`count(*) filter (where ${or(isNull(points.latitude), isNull(points.longitude))})::int`
                        .mapWith(Number)
                        .as("missing_count"),
            })
            .from(points),
    );

    const selected = tx
        .select()
        .from(points)
        .where(and(isNotNull(points.latitude), isNotNull(points.longitude)))
        .orderBy(points.rank, points.id)
        .limit(MAX_MAP_POINTS)
        .as("selected");

    return tx
        .with(points, totals)
        .select({
            valid_count: totals.valid_count,
            missing_count: totals.missing_count,
            kind: selected.kind,
            id: selected.id,
            label: selected.label,
            status: selected.status,
            latitude: selected.latitude,
            longitude: selected.longitude,
            address: selected.address,
            customer_name: selected.customer_name,
            service_type: selected.service_type,
            scheduled_at: selected.scheduled_at,
            quoted_price: selected.quoted_price,
        })
        .from(totals)
        .leftJoin(selected, sql`true`)
        .orderBy(selected.rank, selected.id);

}
