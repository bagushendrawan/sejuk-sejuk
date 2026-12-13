import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { submitReport } from "./features/submit-report.ts";
import { getReports } from "./features/get-reports.ts";
import { getReportDetails } from "./features/get-report-details.ts";
import { reviseReport } from "./features/revise-report.ts";
import { getReportHistory } from "./features/get-report-history.ts";
import { uploadReportAttachment } from "./features/upload-report-attachment.ts";
import { getReportAttachments } from "./features/get-report-attachments.ts";
import { recordPayment } from "./features/record-payment.ts";
import { uploadPaymentReceipt } from "./features/upload-payment-receipt.ts";
import { getPayments } from "./features/get-payments.ts";
import { getPaymentSummary } from "./features/get-payment-summary.ts";
import { updatePayment } from "./features/update-payment.ts";
import { deleteReportAttachment } from "./features/delete-report-attachment.ts";
import { analyzeJob } from "../ai/supervisor.ts";
import { openRouter } from "../ai/provider.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const db = createDatabase();

const app = createApp();

const routes = [
    {
        method: "POST",
        path: "/report",
        roles: ["technician"],
        handle: submitReport,
    },
    {
        method: "GET",
        path: "/report",
        roles: ["manager", "technician"],
        handle: getReports,
    },
    {
        method: "GET",
        path: "/report/:id",
        roles: ["manager", "technician"],
        handle: getReportDetails,
    },
    {
        method: "POST",
        path: "/report/:id/revise",
        roles: ["technician"],
        handle: reviseReport,
    },
    {
        method: "GET",
        path: "/report/order/:id/history",
        roles: ["manager", "technician"],
        handle: getReportHistory,
    },
    {
        method: "POST",
        path: "/report/:id/attachments",
        roles: ["technician"],
        handle: uploadReportAttachment,
    },
    {
        method: "GET",
        path: "/report/:id/attachments",
        roles: ["manager", "technician"],
        handle: getReportAttachments,
    },
    {
        method: "POST",
        path: "/report/:id/payments",
        roles: ["admin", "technician"],
        handle: recordPayment,
    },
    {
        method: "POST",
        path: "/report/payments/:id/receipt",
        roles: ["admin", "technician"],
        handle: uploadPaymentReceipt,
    },
    {
        method: "GET",
        path: "/report/order/:id/payments",
        roles: ["admin", "manager", "technician"],
        handle: getPayments,
    },
    {
        method: "GET",
        path: "/report/order/:id/payment-summary",
        roles: ["admin", "manager", "technician"],
        handle: getPaymentSummary,
    },
    {
        method: "PATCH",
        path: "/report/payments/:id",
        roles: ["admin"],
        handle: updatePayment,
    },
    {
        method: "DELETE",
        path: "/report/:id/attachments/:attachment_id",
        roles: ["technician"],
        handle: deleteReportAttachment,
    },
] as const;

for (const { method, path, roles, handle } of routes) {
    app.on(method, path, readInput, authorize(db, roles), async (c) => {
        const { actor, input, requestId, headers } = c.var;

        const id = c.req.param("id") ?? "";

        const attachmentId = c.req.param("attachment_id") ?? "";

        const result = await handle({
            db,
            actor,
            input,
            id,
            attachmentId,
            requestId,
        });

        if (
            path === "/report/:id/revise" &&
            "order_id" in result &&
            typeof result.order_id === "string"
        ) {
            EdgeRuntime.waitUntil(
                analyzeJob({
                    db,
                    actor,
                    id: result.order_id,
                    input: {},
                    infer: openRouter(),
                    signal: AbortSignal.timeout(60_000),
                }).catch((error) =>
                    console.error("Automatic workflow analysis failed", error),
                ),
            );

        }
        if ("meta" in result) {
            const { meta, ...data } = result;

            return Response.json(
                {
                    data: "data" in data ? data.data : data,
                    meta,
                    request_id: requestId,
                },
                { headers },
            );

        }
        return Response.json(
            { data: result, request_id: requestId },
            { headers },
        );

    });

}

Deno.serve(app.fetch);
