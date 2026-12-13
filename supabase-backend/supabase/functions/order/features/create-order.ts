import { parseRequest } from "../../_shared/request-schema.ts";
import { createOrderInput, scheduleSchema } from "../schemas.ts";
import {
    assignments,
    branches as branchesTable,
    customers as customersTable,
    orderVersions,
    orders as ordersTable,
    users,
} from "../../_shared/schema.ts";
import { and, eq, getTableColumns, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { inArray } from "npm:drizzle-orm@0.45.2";
import { validateCoordinates } from "../../_shared/validate-coordinates.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function createOrder({ db, actor, input }: OrderRequest) {
    const { branch_id, customer_id, technician_id, ...versionFields } =
        parseRequest(createOrderInput, input);

    validateCoordinates(versionFields.latitude, versionFields.longitude);

    parseRequest(scheduleSchema, versionFields);

    return db.transaction(async (tx) => {
        const [branch] = await tx
            .select({ id: branchesTable.id })
            .from(branchesTable)
            .where(
                and(
                    eq(branchesTable.id, branch_id),
                    eq(branchesTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!branch) {
            throw new HttpError(404, "Resource not found");

        }
        const [customer] = await tx
            .select({
                id: customersTable.id,
                name: customersTable.name,
                phone: customersTable.phone,
            })
            .from(customersTable)
            .where(
                and(
                    eq(customersTable.id, customer_id),
                    eq(customersTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!customer) {
            throw new HttpError(404, "Resource not found");

        }
        const [technician] = await tx
            .select({ id: users.id, role: users.role, status: users.status })
            .from(users)
            .where(
                and(
                    eq(users.id, technician_id),
                    inArray(
                        users.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!technician) throw new HttpError(404, "Resource not found");

        if (technician.role !== "technician" || technician.status !== "active")
            throw new HttpError(409, "Not an active technician");

        const orderId = crypto.randomUUID().slice(0, 8).toUpperCase();

        const versionId = crypto.randomUUID().slice(0, 8).toUpperCase();

        await tx.execute(sql`set constraints all deferred`);

        const [order] = await tx
            .insert(ordersTable)
            .values({
                id: orderId,
                branch_id: branch_id,
                current_version_id: versionId,
                status: "assigned",
                created_by: actor.id,
            })
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (!order) {
            throw new HttpError(404, "Resource not found");

        }

        const [version] = await tx
            .insert(orderVersions)
            .values({
                ...versionFields,
                id: versionId,
                order_id: orderId,
                version: 1,
                created_by: actor.id,
                customer_id: customer.id,
                customer_name: customer.name,
                customer_phone: customer.phone,
            })
            .returning();

        if (
            !version ||
            !(await writeAuditLog(tx, actor, {
                action: "order.created",
                entity_type: "order",
                entity_id: orderId,
                order_id: orderId,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        const [assignment] = await tx
            .insert(assignments)
            .values({
                order_id: orderId,
                technician_id: technician.id,
                assigned_by: actor.id,
                assigned_version_id: versionId,
                status: "assigned",
            })
            .returning();

        if (
            !assignment ||
            !(await writeAuditLog(tx, actor, {
                action: "order.assigned",
                entity_type: "order",
                entity_id: orderId,
                order_id: orderId,
                metadata: { assignment_id: assignment.id },
            }))
        )
            throw new HttpError(500, "Could not assign technician");

        return { order, current_version: version, assignment };

    });

}
