import { parseRequest } from "../../_shared/request-schema.ts";
import { approveReportInput } from "../schemas.ts";
import {
    managerReviews as managerReviewsTable,
    orders as ordersTable,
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
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReviewRequest } from "../types.ts";

export async function approveReport({ db, actor, input, id }: ReviewRequest) {
    const { remarks } = parseRequest(approveReportInput, input);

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
            .select({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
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
        const [priorReview] = await tx
            .select({ id: managerReviewsTable.id })
            .from(managerReviewsTable)
            .where(eq(managerReviewsTable.report_id, report.id))
            .limit(1);

        if (priorReview) {
            throw new HttpError(409, "Report already reviewed");

        }

        const [review] = await tx
            .insert(managerReviewsTable)
            .values({
                report_id: report.id,
                manager_id: actor.id,
                status: "approved",
                remarks,
            })
            .returning();

        if (!review) {
            throw new HttpError(404, "Resource not found");

        }

        const [changed] = await tx
            .update(ordersTable)
            .set({
                status: "reviewed",
                reviewed_by: actor.id,
                reviewed_at: new Date(),
                updated_at: new Date(),
            })
            .where(eq(ordersTable.id, order.id))
            .returning({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !changed ||
            !(await writeAuditLog(tx, actor, {
                action: "review.approved",
                entity_type: "manager_review",
                entity_id: review.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return { review, order: changed };

    });

}
