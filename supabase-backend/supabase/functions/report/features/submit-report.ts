import { submitReportInput } from "../schemas.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, desc, eq, inArray, isNull } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function submitReport({ db, actor, input }: ReportRequest) {
    const { order_id, ...reportFields } = parseRequest(
        submitReportInput,
        input,
    );

    return db.transaction(async (tx) => {
        const [order] = await tx
            .select()
            .from(ordersTable)
            .where(
                and(
                    eq(ordersTable.id, order_id),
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
        const [assignment] = await tx
            .select({ id: assignmentsTable.id })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    eq(assignmentsTable.technician_id, actor.id),
                ),
            );

        if (!assignment) {
            throw new HttpError(404, "Resource not found");

        }
        if (order.status !== "in_progress") {
            throw new HttpError(409, "Invalid order status");

        }
        const [active] = await tx
            .select()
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
        if (active.technician_id !== actor.id) {
            throw new HttpError(403, "Forbidden");

        }
        if (
            order.current_version_id !== active.accepted_version_id ||
            order.current_version_id !== input.expected_version_id
        ) {
            throw new HttpError(409, "Order version changed");

        }

        const [existing] = await tx
            .select({ id: reportsTable.id })
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .limit(1);

        if (existing) {
            throw new HttpError(409, "Report already submitted");

        }
        const [version] = await tx
            .select()
            .from(orderVersionsTable)
            .where(eq(orderVersionsTable.id, order.current_version_id));

        if (!version) {
            throw new HttpError(404, "Resource not found");

        }

        const [saved] = await tx
            .insert(reportsTable)
            .values({
                ...reportFields,
                order_id: order.id,
                assignment_id: active.id,
                order_version_id: version.id,
                technician_id: actor.id,
                technician_name: actor.name,
                quoted_price: version.quoted_price,
                extra_charges: String(reportFields.extra_charges),
                version: 1,
            })
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "report.submitted",
                entity_type: "report",
                entity_id: saved.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return saved;

    });

}
