import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { createUser } from "./features/create-user.ts";
import { getUsers } from "./features/get-users.ts";
import { getUserDetails } from "./features/get-user-details.ts";
import { updateUser } from "./features/update-user.ts";
import { updateUserStatus } from "./features/update-user-status.ts";
import { updateUserRole } from "./features/update-user-role.ts";
import { resetUserPassword } from "./features/reset-user-password.ts";
import { transferTechnician } from "./features/transfer-technician.ts";
import { getTechnicians } from "./features/get-technicians.ts";
import { getTechnicianDetails } from "./features/get-technician-details.ts";
import { createBranch } from "./features/create-branch.ts";
import { getBranches } from "./features/get-branches.ts";
import { updateBranch } from "./features/update-branch.ts";
import { getCompany } from "./features/get-company.ts";
import { updateCompany } from "./features/update-company.ts";
import { getAuditLogs } from "./features/get-audit-logs.ts";

const db = createDatabase();

const app = createApp();

const routes = [
    {
        method: "POST",
        path: "/admin/users",
        roles: ["admin"],
        handle: createUser,
    },
    { method: "GET", path: "/admin/users", roles: ["admin"], handle: getUsers },
    {
        method: "GET",
        path: "/admin/technicians",
        roles: ["admin", "manager"],
        handle: getTechnicians,
    },
    {
        method: "POST",
        path: "/admin/branches",
        roles: ["admin"],
        handle: createBranch,
    },
    {
        method: "GET",
        path: "/admin/branches",
        roles: ["admin", "manager"],
        handle: getBranches,
    },
    {
        method: "GET",
        path: "/admin/company",
        roles: ["admin", "manager"],
        handle: getCompany,
    },
    {
        method: "PATCH",
        path: "/admin/company",
        roles: ["admin"],
        handle: updateCompany,
    },
    {
        method: "GET",
        path: "/admin/audit-logs",
        roles: ["admin", "manager"],
        handle: getAuditLogs,
    },
    {
        method: "GET",
        path: "/admin/users/:id",
        roles: ["admin"],
        handle: getUserDetails,
    },
    {
        method: "PATCH",
        path: "/admin/users/:id",
        roles: ["admin"],
        handle: updateUser,
    },
    {
        method: "PATCH",
        path: "/admin/users/:id/status",
        roles: ["admin"],
        handle: updateUserStatus,
    },
    {
        method: "PATCH",
        path: "/admin/users/:id/role",
        roles: ["admin"],
        handle: updateUserRole,
    },
    {
        method: "POST",
        path: "/admin/users/:id/reset-password",
        roles: ["admin"],
        handle: resetUserPassword,
    },
    {
        method: "POST",
        path: "/admin/technicians/:id/transfer",
        roles: ["admin"],
        handle: transferTechnician,
    },
    {
        method: "GET",
        path: "/admin/technicians/:id",
        roles: ["admin", "manager"],
        handle: getTechnicianDetails,
    },
    {
        method: "PATCH",
        path: "/admin/branches/:id",
        roles: ["admin"],
        handle: updateBranch,
    },
] as const;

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
