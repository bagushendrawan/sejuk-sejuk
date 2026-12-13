import { SignJWT, jwtVerify } from "npm:jose@5.9.6";
import { and, eq, inArray } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import {
    customerFeedback,
    orderVersions,
    orders,
} from "../../_shared/schema.ts";
import { getJwtSecret } from "../../_shared/jwt-secret.ts";
import { HttpError } from "../../_shared/http-error.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import type { Database } from "../../_shared/database.ts";
import type { ReviewRequest } from "../types.ts";
import { createFeedbackInput } from "../schemas.ts";

export async function createCustomerLink({ db, actor, id }: ReviewRequest) {
    const [order] = await db
        .select({ id: orders.id, status: orders.status })
        .from(orders)
        .where(
            and(
                eq(orders.id, id),
                inArray(
                    orders.branch_id,
                    companyBranchIds(db, actor.company_id),
                ),
            ),
        );

    if (!order) throw new HttpError(404, "Order not found");

    if (!["reviewed", "closed"].includes(order.status))
        throw new HttpError(409, "Order has not been reviewed");

    const token = await new SignJWT({ purpose: "customer-feedback" })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuer("sejuk-sejuk")
        .setAudience("customer-feedback")
        .setSubject(order.id)
        .setIssuedAt()
        .setExpirationTime("30d")
        .sign(getJwtSecret("sign"));

    return { token };

}

export async function submitCustomerLink(
    db: Database,
    input: Record<string, unknown>,
) {
    if (typeof input.token !== "string" || input.token.length > 2048)
        throw new HttpError(401, "Invalid or expired feedback link");

    if (typeof input.remarks === "string" && input.remarks.length > 1000)
        throw new HttpError(400, "Feedback must be 1000 characters or fewer");

    let orderId: string;

    try {
        const { payload } = await jwtVerify(
            input.token,
            getJwtSecret("verify"),
            {
                algorithms: ["HS256"],
                issuer: "sejuk-sejuk",
                audience: "customer-feedback",
                requiredClaims: ["exp", "sub"],
            },
        );

        if (
            payload.purpose !== "customer-feedback" ||
            typeof payload.sub !== "string"
        )
            throw new Error();

        orderId = payload.sub;

    } catch {
        throw new HttpError(401, "Invalid or expired feedback link");

    }
    const { score, remarks } = parseRequest(createFeedbackInput, input);

    return await db.transaction(async (tx) => {
        const [order] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, orderId))
            .for("update");

        if (!order || !["reviewed", "closed"].includes(order.status))
            throw new HttpError(404, "Feedback link unavailable");

        const [existing] = await tx
            .select({ id: customerFeedback.id })
            .from(customerFeedback)
            .where(eq(customerFeedback.order_id, order.id))
            .limit(1);

        if (existing)
            throw new HttpError(409, "Feedback has already been submitted");

        const [version] = await tx
            .select({ customer_id: orderVersions.customer_id })
            .from(orderVersions)
            .where(eq(orderVersions.id, order.current_version_id));

        if (!version) throw new HttpError(404, "Feedback link unavailable");

        await tx.insert(customerFeedback).values({
            order_id: order.id,
            customer_id: version.customer_id,
            score,
            remarks,
        });

        return { submitted: true };

    });

}
