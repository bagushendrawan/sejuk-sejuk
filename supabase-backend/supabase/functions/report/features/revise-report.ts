import { reviseReportInput } from "../schemas.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    managerReviews as managerReviewsTable,
    orders as ordersTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import { and, desc, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function reviseReport({ db, actor, id, input }: ReportRequest) {
    const reportFields = parseRequest(reviseReportInput, input);

    return db.transaction(async (tx) => {
        const [report] = await tx
            .select()
            .from(reportsTable)
            .where(eq(reportsTable.id, id));

        if (!report) {
            throw new HttpError(404, "Resource not found");

        }
        const orderId = report.order_id;

        if (typeof orderId !== "string" || !orderId.trim()) {
            throw new HttpError(400, "id is required");

        }
        const [order] = await tx
            .select()
            .from(ordersTable)
            .where(
                and(
                    eq(ordersTable.id, orderId),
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
        if (report.technician_id !== actor.id) {
            throw new HttpError(403, "Forbidden");

        }
        if (order.status !== "job_done") {
            throw new HttpError(409, "Invalid order status");

        }
        const [latest] = await tx
            .select({ id: reportsTable.id })
            .from(reportsTable)
            .where(eq(reportsTable.order_id, order.id))
            .orderBy(desc(reportsTable.version))
            .limit(1);

        if (
            latest?.id !== report.id ||
            input.expected_report_id !== report.id
        ) {
            throw new HttpError(409, "Report version changed");

        }
        const [rejection] = await tx
            .select({ id: managerReviewsTable.id })
            .from(managerReviewsTable)
            .where(
                and(
                    eq(managerReviewsTable.report_id, report.id),
                    eq(managerReviewsTable.status, "rejected"),
                ),
            )
            .limit(1);

        if (!rejection) {
            throw new HttpError(409, "Rejection required");

        }

        const [revised] = await tx
            .insert(reportsTable)
            .values({
                ...reportFields,
                order_id: report.order_id,
                assignment_id: report.assignment_id,
                order_version_id: report.order_version_id,
                technician_id: report.technician_id,
                technician_name: report.technician_name,
                quoted_price: report.quoted_price,
                extra_charges: String(reportFields.extra_charges),
                version: report.version + 1,
            })
            .returning();

        if (
            !revised ||
            !(await writeAuditLog(tx, actor, {
                action: "report.revised",
                entity_type: "report",
                entity_id: revised.id,
                order_id: order.id,
                metadata: { previous_report_id: report.id },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return revised;

    });

}
