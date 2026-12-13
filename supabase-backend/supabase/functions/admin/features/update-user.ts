import { updateUserInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { users as usersTable } from "../../_shared/schema.ts";
import { and, eq, getTableColumns, sql } from "npm:drizzle-orm@0.45.2";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function updateUser({ db, actor, input, id }: AdminRequest) {
    parseRequest(identifierSchema, id);

    const changes = parseRequest(updateUserInput, input);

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

        const [saved] = await tx
            .update(usersTable)
            .set({ ...changes, updated_at: new Date() })
            .where(eq(usersTable.id, id))
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "user.updated",
                entity_type: "user",
                entity_id: saved.id,
                metadata: changes,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        const { password_hash: _, ...profile } = saved;

        return { ...profile, company_id: actor.company_id };

    });

}
