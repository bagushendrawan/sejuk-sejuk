import { loginCredentials, loginEmail } from "../schemas.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { auditLogs, users } from "../../_shared/schema.ts";
import {
    and,
    count,
    eq,
    getTableColumns,
    gt,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { alias } from "npm:drizzle-orm@0.45.2/pg-core";
import bcrypt from "npm:bcryptjs@2.4.3";
import { SignJWT } from "npm:jose@5.9.6";
import type { Database } from "../../_shared/database.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import { getJwtSecret } from "../../_shared/jwt-secret.ts";

const loginUsers = alias(users, "login_users");

export async function login(db: Database, input: Record<string, unknown>) {
    const email = parseRequest(loginEmail, input.email);

    const credentials = loginCredentials.safeParse({
        email,
        password: input.password,
    });

    if (!credentials.success) throw new HttpError(401, "Invalid credentials");

    const result = await db.transaction(async (tx) => {
        const [user] = await tx
            .select(getTableColumns(loginUsers))
            .from(loginUsers)
            .where(eq(sql`lower(${loginUsers.email})`, credentials.data.email))
            .for("update", { of: loginUsers });

        if (!user) {
            console.warn("Unknown account login failed");

            return new HttpError(401, "Invalid credentials");

        }

        const [attempts] = await tx
            .select({ total: count() })
            .from(auditLogs)
            .where(
                and(
                    eq(auditLogs.actor_id, user.id),
                    eq(auditLogs.action, "auth.login_failed"),
                    gt(
                        auditLogs.created_at,
                        sql`now() - interval '15 minutes'`,
                    ),
                ),
            );

        if (attempts.total >= 5) {
            return new HttpError(429, "Too many attempts; try again later");

        }

        const valid =
            user.status === "active" &&
            (await bcrypt.compare(
                credentials.data.password,
                user.password_hash,
            ));

        const action = valid ? "auth.login" : "auth.login_failed";

        const written = await writeAuditLog(tx, user, {
            action,
            entity_type: "user",
            entity_id: user.id,
        });

        if (!written) {
            throw new HttpError(404, "Resource not found");

        }
        if (!valid) {
            // Return the error to commit the failed attempt while the user row is locked.
            return new HttpError(401, "Invalid credentials");

        }

        const accessToken = await new SignJWT({})
            .setProtectedHeader({ alg: "HS256" })
            .setSubject(user.id)
            .setIssuer("sejuk-sejuk")
            .setAudience("sejuk-sejuk-frontend")
            .setIssuedAt()
            .setJti(crypto.randomUUID())
            .setExpirationTime("12h")
            .sign(getJwtSecret("sign"));

        const { password_hash: _, ...safeUser } = user;

        return { user: safeUser, access_token: accessToken, expires_in: 43200 };

    });

    if (result instanceof HttpError) throw result;

    return result;

}
