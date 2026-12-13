import { paymentSummary } from "../payment-summary.ts";
import {
    assignments as assignmentsTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function getPaymentSummary({ db, actor, id }: ReportRequest) {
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
        }

        return paymentSummary(tx, order.id);

    });

}
