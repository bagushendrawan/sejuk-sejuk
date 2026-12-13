import { createFeedbackInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    customerFeedback as customerFeedbackTable,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReviewRequest } from "../types.ts";

export async function submitCustomerFeedback({
    db,
    actor,
    input,
    id,
}: ReviewRequest) {
    parseRequest(identifierSchema, id);

    const { score, remarks } = parseRequest(createFeedbackInput, input);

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

        if (!["reviewed", "closed"].includes(order.status)) {
            throw new HttpError(409, "Invalid order status");

        }

        const [existing] = await tx
            .select({ id: customerFeedbackTable.id })
            .from(customerFeedbackTable)
            .where(eq(customerFeedbackTable.order_id, order.id))
            .limit(1);

        if (existing) {
            throw new HttpError(409, "Feedback exists");

        }

        const [currentVersion] = await tx
            .select()
            .from(orderVersionsTable)
            .where(eq(orderVersionsTable.id, order.current_version_id));

        if (!currentVersion) {
            throw new HttpError(404, "Resource not found");

        }

        const [feedback] = await tx
            .insert(customerFeedbackTable)
            .values({
                order_id: order.id,
                customer_id: currentVersion.customer_id,
                score,
                remarks,
            })
            .returning();

        if (
            !feedback ||
            !(await writeAuditLog(tx, actor, {
                action: "feedback.created",
                entity_type: "customer_feedback",
                entity_id: feedback.id,
                order_id: order.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return feedback;

    });

}
