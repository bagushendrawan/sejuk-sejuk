import {
    identifierSchema,
    parseRequest,
    passwordSchema,
} from "../../_shared/request-schema.ts";
import { users as usersTable } from "../../_shared/schema.ts";
import { and, eq, getTableColumns, sql } from "npm:drizzle-orm@0.45.2";
import bcrypt from "npm:bcryptjs@2.4.3";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function resetUserPassword({
    db,
    actor,
    input,
    id,
}: AdminRequest) {
    parseRequest(identifierSchema, id);

    return db.transaction(async (tx) => {
        const [user] = await tx
            .select({
                ...getTableColumns(usersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(usersTable)
            .where(
                and(
                    eq(usersTable.id, id),
                    eq(usersTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!user) {
            throw new HttpError(404, "Resource not found");

        }

        const password = parseRequest(passwordSchema, input.new_password);

        const [saved] = await tx
            .update(usersTable)
            .set({
                password_hash: await bcrypt.hash(password, 12),
                updated_at: new Date(),
            })
            .where(eq(usersTable.id, id))
            .returning({ id: usersTable.id });

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "user.password_reset",
                entity_type: "user",
                entity_id: id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        return { reset: true };

    });

}
