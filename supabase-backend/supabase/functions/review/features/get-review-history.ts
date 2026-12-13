import {
    assignments as assignmentsTable,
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
} from "npm:drizzle-orm@0.45.2";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReviewRequest } from "../types.ts";

export async function getReviewHistory({ db, actor, id }: ReviewRequest) {
    parseRequest(identifierSchema, id);

    return db.transaction(async (tx) => {
        const [order] = await tx
            .select()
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

        const reviews = await tx
            .select(getTableColumns(managerReviewsTable))
            .from(managerReviewsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, managerReviewsTable.report_id),
            )
            .where(
                and(
                    eq(reportsTable.order_id, order.id),
                    actor.role === "technician"
                        ? eq(reportsTable.technician_id, actor.id)
                        : undefined,
                ),
            )
            .orderBy(
                desc(reportsTable.version),
                desc(managerReviewsTable.created_at),
            );

        return { reviews };

    });

}
