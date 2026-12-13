import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { createCustomer } from "./tasks/create-customer.ts";
import { getCustomers } from "./tasks/get-customers.ts";
import { createOrder } from "./tasks/create-order.ts";
import { getOrders } from "./tasks/get-orders.ts";
import { getAssignedJobs } from "./tasks/get-assigned-jobs.ts";
import { updateCustomer } from "./tasks/update-customer.ts";
import { getOrderDetails } from "./tasks/get-order-details.ts";
import { updateOrder } from "./tasks/update-order.ts";
import { getOrderHistory } from "./tasks/get-order-history.ts";
import { assignTechnician } from "./tasks/assign-technician.ts";
import { reassignTechnician } from "./tasks/reassign-technician.ts";
import { acknowledgeOrder } from "./tasks/acknowledge-order.ts";
import { departToLocation } from "./tasks/depart-to-location.ts";
import { startJob } from "./tasks/start-job.ts";
import { completeJob } from "./tasks/complete-job.ts";
import { postponeOrder } from "./tasks/postpone-order.ts";
import { resumeOrder } from "./tasks/resume-order.ts";
import { cancelOrder } from "./tasks/cancel-order.ts";
import { closeOrder } from "./tasks/close-order.ts";
import { getOrderTimeline } from "./tasks/get-order-timeline.ts";
import { getRecommendedTechnicians } from "./tasks/get-recommended-technicians.ts";

const db = createDatabase();
const app = createApp();
const routes = [
    { method: "POST", path: "/order/customers", roles: ["admin"], handle: createCustomer },
    { method: "GET", path: "/order/customers", roles: ["admin", "manager"], handle: getCustomers },
    { method: "POST", path: "/order", roles: ["admin"], handle: createOrder },
    { method: "GET", path: "/order", roles: ["admin", "manager", "technician"], handle: getOrders },
    { method: "GET", path: "/order/assigned-jobs", roles: ["technician"], handle: getAssignedJobs },
    { method: "PATCH", path: "/order/customers/:id", roles: ["admin"], handle: updateCustomer },
    { method: "GET", path: "/order/:id", roles: ["admin", "manager", "technician"], handle: getOrderDetails },
    { method: "PATCH", path: "/order/:id", roles: ["admin"], handle: updateOrder },
    { method: "GET", path: "/order/:id/versions", roles: ["admin", "manager", "technician"], handle: getOrderHistory },
    { method: "POST", path: "/order/:id/assign", roles: ["admin"], handle: assignTechnician },
    { method: "POST", path: "/order/:id/reassign", roles: ["admin"], handle: reassignTechnician },
    { method: "POST", path: "/order/:id/acknowledge", roles: ["technician"], handle: acknowledgeOrder },
    { method: "POST", path: "/order/:id/depart", roles: ["technician"], handle: departToLocation },
    { method: "POST", path: "/order/:id/start", roles: ["technician"], handle: startJob },
    { method: "POST", path: "/order/:id/complete", roles: ["technician"], handle: completeJob },
    { method: "POST", path: "/order/:id/postpone", roles: ["admin"], handle: postponeOrder },
    { method: "POST", path: "/order/:id/resume", roles: ["admin"], handle: resumeOrder },
    { method: "POST", path: "/order/:id/cancel", roles: ["admin"], handle: cancelOrder },
    { method: "POST", path: "/order/:id/close", roles: ["admin"], handle: closeOrder },
    { method: "GET", path: "/order/:id/timeline", roles: ["admin", "manager", "technician"], handle: getOrderTimeline },
    { method: "GET", path: "/order/:id/recommended-technicians", roles: ["admin"], handle: getRecommendedTechnicians },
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
