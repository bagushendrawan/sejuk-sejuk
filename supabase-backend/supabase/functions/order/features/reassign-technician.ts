import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { reasonSchema } from "../schemas.ts";
import {
    assignments as assignmentsTable,
    orders as ordersTable,
    users as usersTable,
} from "../../_shared/schema.ts";
import {
    and,
    desc,
    eq,
    getTableColumns,
    inArray,
    isNull,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function reassignTechnician({
    db,
    actor,
    input,
    id,
}: OrderRequest) {
    parseRequest(identifierSchema, id);

    return db.transaction(async (tx) => {
        const [order] = await tx
            .select({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(ordersTable)
            .where(
                and(
                    eq(ordersTable.id, id),
                    inArray(
                        ordersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!order) {
            throw new HttpError(404, "Resource not found");

        }

        if (order.status !== "assigned") {
            throw new HttpError(409, "Invalid order status");

        }
        if (order.current_version_id !== input.expected_version_id) {
            throw new HttpError(409, "Order version changed");

        }

        const technicianId = parseRequest(
            identifierSchema,
            input.technician_id,
        );

        const [technician] = await tx
            .select({
                id: usersTable.id,
                role: usersTable.role,
                status: usersTable.status,
            })
            .from(usersTable)
            .where(
                and(
                    eq(usersTable.id, technicianId),
                    inArray(
                        usersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!technician) {
            throw new HttpError(404, "Resource not found");

        }
        if (
            technician.role !== "technician" ||
            technician.status !== "active"
        ) {
            throw new HttpError(409, "Not an active technician");

        }

        const [active] = await tx
            .select({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
            })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    isNull(assignmentsTable.ended_at),
                ),
            )
            .orderBy(desc(assignmentsTable.assigned_at))
            .limit(1);

        if (!active) {
            throw new HttpError(409, "No active assignment");

        }

        if (active.technician_id === technician.id) {
            throw new HttpError(409, "Already assigned");

        }
        const reason = parseRequest(reasonSchema, input.reason);

        const [old] = await tx
            .update(assignmentsTable)
            .set({
                status: "cancelled",
                ended_at: new Date(),
                end_reason: reason.trim(),
            })
            .where(eq(assignmentsTable.id, active.id))
            .returning({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
            });

        if (!old) {
            throw new HttpError(404, "Resource not found");

        }

        const [assignment] = await tx
            .insert(assignmentsTable)
            .values({
                order_id: order.id,
                technician_id: technician.id,
                assigned_by: actor.id,
                assigned_version_id: order.current_version_id,
                status: "assigned",
            })
            .returning({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
            });

        if (!assignment) {
            throw new HttpError(404, "Resource not found");

        }

        const [changed] = await tx
            .update(ordersTable)
            .set({ status: "assigned", updated_at: new Date() })
            .where(eq(ordersTable.id, order.id))
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "order.reassigned",
                entity_type: "order",
                entity_id: order.id,
                order_id: order.id,
                metadata: { assignment_id: assignment.id },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return { old_assignment: old, new_assignment: assignment };

    });

}
