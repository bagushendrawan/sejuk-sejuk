import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { getPendingReviews } from "./tasks/get-pending-reviews.ts";
import { getCustomerFeedback } from "./tasks/get-customer-feedback.ts";
import { getReviewDetails } from "./tasks/get-review-details.ts";
import { approveReport } from "./tasks/approve-report.ts";
import { rejectReport } from "./tasks/reject-report.ts";
import { getReviewHistory } from "./tasks/get-review-history.ts";
import { submitCustomerFeedback } from "./tasks/submit-customer-feedback.ts";
import { updateCustomerFeedback } from "./tasks/update-customer-feedback.ts";

const db = createDatabase();
const app = createApp();
const routes = [
    { method: "GET", path: "/review/pending", roles: ["manager"], handle: getPendingReviews },
    { method: "GET", path: "/review/feedback", roles: ["admin", "manager", "technician"], handle: getCustomerFeedback },
    { method: "GET", path: "/review/report/:id", roles: ["manager"], handle: getReviewDetails },
    { method: "POST", path: "/review/report/:id/approve", roles: ["manager"], handle: approveReport },
    { method: "POST", path: "/review/report/:id/reject", roles: ["manager"], handle: rejectReport },
    { method: "GET", path: "/review/order/:id/history", roles: ["admin", "manager", "technician"], handle: getReviewHistory },
    { method: "POST", path: "/review/order/:id/feedback", roles: ["admin"], handle: submitCustomerFeedback },
    { method: "PATCH", path: "/review/order/:id/feedback", roles: ["admin"], handle: updateCustomerFeedback },
] as const;

for (const { method, path, roles, handle } of routes) {
    app.on(method, path, readInput, authorize(db, roles), async (c) => {
        const { actor, input, requestId, headers } = c.var;
        const id = c.req.param("id") ?? "";
        const result = await handle({ db, actor, input, id });
        if ("meta" in result) {
            const { meta, ...data } = result;
            return Response.json({ data: "data" in data ? data.data : data, meta, request_id: requestId }, { headers });
        }
        return Response.json({ data: result, request_id: requestId }, { headers });
    });
}

Deno.serve(app.fetch);
