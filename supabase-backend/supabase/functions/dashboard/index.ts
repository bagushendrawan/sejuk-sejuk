import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { parseRequest } from "../_shared/request-schema.ts";
import { dashboardDates, requiredDashboardDates } from "./schemas.ts";
import { getDashboardOverview } from "./features/get-dashboard-overview.ts";
import { getOrderStatistics } from "./features/get-order-statistics.ts";
import { getOrderTrends } from "./features/get-order-trends.ts";
import { getTechnicianWorkload } from "./features/get-technician-workload.ts";
import { getTechnicianPerformance } from "./features/get-technician-performance.ts";
import { getBranchPerformance } from "./features/get-branch-performance.ts";
import { getRevenueStatistics } from "./features/get-revenue-statistics.ts";
import { getOutstandingPayments } from "./features/get-outstanding-payments.ts";
import { getReviewStatistics } from "./features/get-review-statistics.ts";
import { getCustomerSatisfaction } from "./features/get-customer-satisfaction.ts";
import { getServiceTypeStatistics } from "./features/get-service-type-statistics.ts";
import { getGeographicalDistribution } from "./features/get-geographical-distribution.ts";
import { getRecentActivities } from "./features/get-recent-activities.ts";
import { getTechnicianDashboard } from "./features/get-technician-dashboard.ts";

const db = createDatabase();

const app = createApp();

const routes = [
    {
        method: "GET",
        path: "/dashboard/overview",
        roles: ["admin", "manager"],
        handle: getDashboardOverview,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/order-status",
        roles: ["admin", "manager"],
        handle: getOrderStatistics,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/order-trends",
        roles: ["admin", "manager"],
        handle: getOrderTrends,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/technician-workload",
        roles: ["admin", "manager"],
        handle: getTechnicianWorkload,
        dateRangeRequired: false,
    },
    {
        method: "GET",
        path: "/dashboard/technician-performance",
        roles: ["admin", "manager"],
        handle: getTechnicianPerformance,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/branch-performance",
        roles: ["admin", "manager"],
        handle: getBranchPerformance,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/revenue",
        roles: ["admin", "manager"],
        handle: getRevenueStatistics,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/outstanding",
        roles: ["admin", "manager"],
        handle: getOutstandingPayments,
        dateRangeRequired: false,
    },
    {
        method: "GET",
        path: "/dashboard/review-status",
        roles: ["admin", "manager"],
        handle: getReviewStatistics,
        dateRangeRequired: false,
    },
    {
        method: "GET",
        path: "/dashboard/customer-satisfaction",
        roles: ["admin", "manager"],
        handle: getCustomerSatisfaction,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/service-types",
        roles: ["admin", "manager"],
        handle: getServiceTypeStatistics,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/geography",
        roles: ["admin", "manager"],
        handle: getGeographicalDistribution,
        dateRangeRequired: true,
    },
    {
        method: "GET",
        path: "/dashboard/activities",
        roles: ["admin", "manager"],
        handle: getRecentActivities,
        dateRangeRequired: false,
    },
    {
        method: "GET",
        path: "/dashboard/technician",
        roles: ["technician"],
        handle: getTechnicianDashboard,
        dateRangeRequired: true,
    },
] as const;

for (const { method, path, roles, handle, dateRangeRequired } of routes) {
    app.on(
        method,
        path,
        readInput,
        async (c, next) => {
            parseRequest(
                dateRangeRequired ? requiredDashboardDates : dashboardDates,
                c.var.input,
            );

            await next();

        },
        authorize(db, roles),
        async (c) => {
            const { actor, input, requestId, headers } = c.var;

            const result = await handle({ db, actor, input });

            return Response.json(
                { ...result, request_id: requestId },
                { headers },
            );

        },
    );

}

Deno.serve(app.fetch);
