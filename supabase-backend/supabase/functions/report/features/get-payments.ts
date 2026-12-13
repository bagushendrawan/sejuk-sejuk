import {
    assignments as assignmentsTable,
    orders as ordersTable,
    payments as paymentsTable,
    reports as reportsTable,
} from "../../_shared/schema.ts";
import {
    and,
    count,
    desc,
    eq,
    getTableColumns,
    inArray,
} from "npm:drizzle-orm@0.45.2";
import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { signedUrl } from "../../_shared/signed-url.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { ReportRequest } from "../types.ts";

export async function getPayments({ db, actor, id, input }: ReportRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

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

        const filters = and(
            eq(reportsTable.order_id, id),
            actor.role === "technician"
                ? eq(reportsTable.technician_id, actor.id)
                : undefined,
        );

        const payments = await tx
            .select(getTableColumns(paymentsTable))
            .from(paymentsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, paymentsTable.report_id),
            )
            .where(filters)
            .orderBy(desc(paymentsTable.created_at))
            .limit(limit)
            .offset((page - 1) * limit);

        const [total] = await tx
            .select({ value: count() })
            .from(paymentsTable)
            .innerJoin(
                reportsTable,
                eq(reportsTable.id, paymentsTable.report_id),
            )
            .where(filters);

        const signed = await Promise.all(
            payments.map(async (row) => ({
                ...row,
                receipt_signed_url: row.receipt_url
                    ? await signedUrl(row.receipt_url)
                    : null,
            })),
        );

        return { payments: signed, meta: { page, limit, total: total.value } };

    });

}
