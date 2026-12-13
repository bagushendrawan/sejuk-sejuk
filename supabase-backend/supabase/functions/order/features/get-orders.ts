import {
    assignments,
    orderVersions,
    orders,
    users,
} from "../../_shared/schema.ts";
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

export async function getOrders({ db, actor, input }: OrderRequest) {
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

            const filters = and(
                inArray(
                    orders.branch_id,
                    companyBranchIds(tx, actor.company_id),
                ),
                actor.role === "technician" ? visibleToTechnician : undefined,
                technicianAssignment,
                input.status
                    ? sql`${orders.status}::text = ${String(input.status)}`
                    : undefined,
                input.branch_id
                    ? eq(orders.branch_id, String(input.branch_id))
                    : undefined,
                search
                    ? or(
                          ilike(orderVersions.customer_name, pattern),
                          ilike(orderVersions.service_address, pattern),
                          ilike(orders.order_no, pattern),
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
                    sql`case when ${orders.status} = 'new' then 0 when ${orders.status} = 'assigned' then 1 when ${orders.status} = 'in_progress' then 2 else 3 end`,
                    sql`(select max(a.assigned_at) from company_service.assignments a where a.order_id = ${orders.id}) desc nulls last`,
                    desc(orders.created_at),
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

            const orderAssignments = orderIds.length
                ? await tx
                      .select({
                          ...getTableColumns(assignments),
                          order_version_id: assignments.assigned_version_id,
                          technician_name: users.name,
                      })
                      .from(assignments)
                      .leftJoin(users, eq(users.id, assignments.technician_id))
                      .where(
                          and(
                              inArray(assignments.order_id, orderIds),
                              actor.role === "technician"
                                  ? eq(assignments.technician_id, actor.id)
                                  : undefined,
                          ),
                      )
                      .orderBy(desc(assignments.assigned_at))
                : [];

            const counts = await tx
                .select({ status: orders.status, total: count() })
                .from(orders)
                .where(
                    and(
                        inArray(
                            orders.branch_id,
                            companyBranchIds(tx, actor.company_id),
                        ),
                        actor.role === "technician"
                            ? visibleToTechnician
                            : undefined,
                    ),
                )
                .groupBy(orders.status);

            return {
                orders: pageOrders.map(({ order, currentVersion }) => ({
                    ...order,
                    current_version: currentVersion,
                    assignments: orderAssignments.filter(
                        (assignment) => assignment.order_id === order.id,
                    ),
                })),
                counts,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
