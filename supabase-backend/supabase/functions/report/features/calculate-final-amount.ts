import {
    assignments as assignmentsTable,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
} from "../../_shared/schema.ts";
import { and, eq, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { validateAmount } from "../../_shared/validate-amount.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import type { Transaction } from "../../_shared/database.ts";
import { HttpError } from "../../_shared/http-error.ts";

// Internal calculation for an already authenticated actor in the caller's transaction.
export async function calculateFinalAmount({
    tx,
    actor,
    input,
}: {
    tx: Transaction;

    actor: { id: string; role: string; company_id: string };

    input: Record<string, unknown>;

}) {
    const [version] = await tx
        .select({
            order_id: orderVersionsTable.order_id,
            quoted_price: orderVersionsTable.quoted_price,
        })
        .from(orderVersionsTable)
        .where(eq(orderVersionsTable.id, sql.param(input.order_version_id)));

    if (!version) {
        throw new HttpError(404, "Resource not found");

    }
    if (typeof version.order_id !== "string" || !version.order_id.trim()) {
        throw new HttpError(400, "id is required");

    }
    const [order] = await tx
        .select({ id: ordersTable.id })
        .from(ordersTable)
        .where(
            and(
                eq(ordersTable.id, version.order_id),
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

    const extra = input.extra_charges;

    validateAmount(extra);

    const quotedPrice = Number(version.quoted_price);

    return {
        quoted_price: quotedPrice,
        extra_charges: extra,
        final_amount:
            (Math.round(quotedPrice * 100) + Math.round(extra * 100)) / 100,
    };

}
