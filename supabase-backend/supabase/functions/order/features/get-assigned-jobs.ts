import { assignments, orderVersions, orders } from "../../_shared/schema.ts";
import {
    and,
    count,
    desc,
    eq,
    exists,
    getTableColumns,
    gte,
    ilike,
    inArray,
    isNull,
    lt,
    or,
    sql,
} from "npm:drizzle-orm@0.45.2";
import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { OrderRequest } from "../types.ts";

export async function getAssignedJobs({ db, actor, input }: OrderRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const ownAssignment = exists(
                tx
                    .select({ id: assignments.id })
                    .from(assignments)
                    .where(
                        and(
                            eq(assignments.order_id, orders.id),
                            eq(assignments.technician_id, actor.id),
                            input.history === "true"
                                ? undefined
                                : isNull(assignments.ended_at),
                        ),
                    ),
            );

            const technicianAssignment = input.technician_id
                ? exists(
                      tx
                          .select({ id: assignments.id })
                          .from(assignments)
                          .where(
                              and(
                                  eq(assignments.order_id, orders.id),
                                  eq(
                                      assignments.technician_id,
                                      String(input.technician_id),
                                  ),
                              ),
                          ),
                  )
                : undefined;

            const search = String(input.search ?? "").toLowerCase();

            const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;

            const baseFilters = and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                ownAssignment,
                technicianAssignment,
                input.branch_id
                    ? eq(orders.branch_id, String(input.branch_id))
                    : undefined,
                search
                    ? or(
                          ilike(orderVersions.customer_name, pattern),
                          ilike(orderVersions.service_address, pattern),
                      )
                    : undefined,
                typeof input.from === "string"
                    ? gte(
                          orders.created_at,
                          new Date(input.from + "T00:00:00+08:00"),
                      )
                    : undefined,
                typeof input.to === "string"
                    ? lt(
                          orders.created_at,
                          new Date(input.to + "T00:00:00+08:00"),
                      )
                    : undefined,
            );

            const filters = and(
                baseFilters,
                input.status
                    ? sql`${orders.status}::text = ${String(input.status)}`
                    : undefined,
            );

            const counts = await tx
                .select({ status: orders.status, total: count() })
                .from(orders)
                .innerJoin(
                    orderVersions,
                    eq(orderVersions.id, orders.current_version_id),
                )
                .where(baseFilters)
                .groupBy(orders.status);

            const pageOrders = await tx
                .select({
                    order: {
                        ...getTableColumns(orders),
                        company_id: sql<string>`${actor.company_id}::text`,
                    },
                    currentVersion: getTableColumns(orderVersions),
                })
                .from(orders)
                .innerJoin(
                    orderVersions,
                    eq(orderVersions.id, orders.current_version_id),
                )
                .where(filters)
                .orderBy(
                    desc(
                        sql`(select max(a.assigned_at) from company_service.assignments a where a.order_id = ${orders.id} and a.technician_id = ${actor.id})`,
                    ),
                    orders.id,
                )
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(orders)
                .innerJoin(
                    orderVersions,
                    eq(orderVersions.id, orders.current_version_id),
                )
                .where(filters);

            const orderIds = pageOrders.map((row) => row.order.id);

            const ownAssignments = orderIds.length
                ? await tx
                      .select({
                          ...getTableColumns(assignments),
                          order_version_id: assignments.assigned_version_id,
                      })
                      .from(assignments)
                      .where(
                          and(
                              inArray(assignments.order_id, orderIds),
                              eq(assignments.technician_id, actor.id),
                          ),
                      )
                      .orderBy(desc(assignments.assigned_at))
                : [];

            return {
                counts,
                jobs: pageOrders.map(({ order, currentVersion }) => ({
                    ...order,
                    current_version: currentVersion,
                    assignments: ownAssignments
                        .filter(
                            (assignment) => assignment.order_id === order.id,
                        )
                        .map((assignment) => ({
                            ...assignment,
                            acknowledgement_stale:
                                assignment.accepted_version_id !==
                                currentVersion.id,
                        })),
                })),
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
