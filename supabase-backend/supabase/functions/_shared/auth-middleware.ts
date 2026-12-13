import { users } from "./schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import type { MiddlewareHandler } from "npm:hono@4.13.24";
import { jwtVerify } from "npm:jose@5.9.6";
import type { Database } from "./database.ts";
import { HttpError } from "./http-error.ts";
import type { RequestContext } from "./http-middleware.ts";
import { getJwtSecret } from "./jwt-secret.ts";

export type Role = typeof users.$inferSelect.role;

export type Actor = {
    id: string;

    company_id: string;

    role: Role;

    name: string;

};

export function authorize(
    db: Database,
    roles: readonly Role[],
): MiddlewareHandler<RequestContext> {
    return async (c, next) => {
        const authorization = c.req.header("Authorization") ?? "";

        if (!authorization.startsWith("Bearer "))
            throw new HttpError(401, "Unauthorized");

        const { payload } = await jwtVerify(
            authorization.slice(7),
            getJwtSecret("verify"),
            {
                algorithms: ["HS256"],
                requiredClaims: ["exp"],
                issuer: "sejuk-sejuk",
                audience: "sejuk-sejuk-frontend",
            },
        );

        if (typeof payload.sub !== "string" || !payload.sub)
            throw new HttpError(401, "Unauthorized");

        const [actor] = await db
            .select({
                id: users.id,
                company_id: users.company_id,
                role: users.role,
                name: users.name,
            })
            .from(users)
            .where(and(eq(users.id, payload.sub), eq(users.status, "active")));

        if (!actor) throw new HttpError(401, "Unauthorized");

        if (!roles.includes(actor.role)) throw new HttpError(403, "Forbidden");

        c.set("actor", actor);

        await next();

    };

}
