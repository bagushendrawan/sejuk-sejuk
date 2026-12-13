import {
    assignments as assignmentsTable,
    branches,
    users,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
    payments as paymentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import {
    and,
    desc,
    eq,
    getTableColumns,
    inArray,
    sql,
} from "npm:drizzle-orm@0.45.2";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function getOrderDetails({ db, actor, id }: OrderRequest) {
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

        if (actor.role === "technician") {
            const [visibleAssignment] = await tx
                .select({ id: assignmentsTable.id })
                .from(assignmentsTable)
                .where(
                    and(
                        eq(assignmentsTable.order_id, id),
                        eq(assignmentsTable.technician_id, actor.id),
                    ),
                );

            if (!visibleAssignment) {
                throw new HttpError(404, "Resource not found");

            }
        }

        const assignments = await tx
            .select({
                ...getTableColumns(assignmentsTable),
                order_version_id: assignmentsTable.assigned_version_id,
                technician_name: users.name,
                branch_name: branches.name,
                branch_latitude: branches.latitude,
                branch_longitude: branches.longitude,
            })
            .from(assignmentsTable)
            .leftJoin(users, eq(users.id, assignmentsTable.technician_id))
            .leftJoin(branches, eq(branches.id, users.branch_id))
            .where(eq(assignmentsTable.order_id, order.id))
            .orderBy(desc(assignmentsTable.assigned_at));

        const reports = await tx
            .select()
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(reportsTable.version));

        const [currentVersion] = await tx
            .select()
            .from(orderVersionsTable)
            .where(eq(orderVersionsTable.id, order.current_version_id));

        if (!currentVersion) {
            throw new HttpError(404, "Resource not found");

        }

        const [latest] = reports;

        const payments = await tx
            .select({ amount: paymentsTable.amount })
            .from(paymentsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, paymentsTable.report_id),
            )
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(paymentsTable.created_at));

        const paid = payments.reduce(
            (total, payment) =>
                total + Math.round(Number(payment.amount) * 100),
            0,
        );

        const due = latest
            ? Math.round(Number(latest.final_amount) * 100)
            : null;

        const summary = {
            final_amount: due === null ? null : due / 100,
            total_paid: paid / 100,
            outstanding: due === null ? null : Math.max(due - paid, 0) / 100,
            overpaid: due === null ? null : Math.max(paid - due, 0) / 100,
            currency: "MYR",
        };

        return {
            order,
            current_version: currentVersion,
            assignments:
                actor.role === "technician"
                    ? assignments.filter(
                          (row) => row.technician_id === actor.id,
                      )
                    : assignments,
            report:
                actor.role === "admin"
                    ? null
                    : (reports.find(
                          (row) =>
                              actor.role !== "technician" ||
                              row.technician_id === actor.id,
                      ) ?? null),
            payment_summary: summary,
        };

    });

}
