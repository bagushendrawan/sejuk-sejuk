import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { getPendingReviews } from "./features/get-pending-reviews.ts";
import { getCustomerFeedback } from "./features/get-customer-feedback.ts";
import { getReviewDetails } from "./features/get-review-details.ts";
import { approveReport } from "./features/approve-report.ts";
import { rejectReport } from "./features/reject-report.ts";
import { getReviewHistory } from "./features/get-review-history.ts";
import {
    createCustomerLink,
    submitCustomerLink,
} from "./features/customer-link.ts";

const db = createDatabase();

const app = createApp();

const routes = [
    {
        method: "GET",
        path: "/review/pending",
        roles: ["manager"],
        handle: getPendingReviews,
    },
    {
        method: "GET",
        path: "/review/feedback",
        roles: ["admin", "manager", "technician"],
        handle: getCustomerFeedback,
    },
    {
        method: "GET",
        path: "/review/report/:id",
        roles: ["manager"],
        handle: getReviewDetails,
    },
    {
        method: "POST",
        path: "/review/report/:id/approve",
        roles: ["manager"],
        handle: approveReport,
    },
    {
        method: "POST",
        path: "/review/report/:id/reject",
        roles: ["manager"],
        handle: rejectReport,
    },
    {
        method: "GET",
        path: "/review/order/:id/history",
        roles: ["admin", "manager", "technician"],
        handle: getReviewHistory,
    },
    {
        method: "POST",
        path: "/review/order/:id/feedback-link",
        roles: ["admin", "manager"],
        handle: createCustomerLink,
    },
] as const;

app.post("/review/customer-feedback", readInput, async (c) => {
    const result = await submitCustomerLink(db, c.var.input);

    return Response.json(
        { data: result, request_id: c.var.requestId },
        { headers: c.var.headers },
    );

});

for (const { method, path, roles, handle } of routes) {
    app.on(method, path, readInput, authorize(db, roles), async (c) => {
        const { actor, input, requestId, headers } = c.var;

        const id = c.req.param("id") ?? "";

        const result = await handle({ db, actor, input, id });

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
