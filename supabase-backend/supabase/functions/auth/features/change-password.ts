import { currentPasswordSchema, newPasswordSchema } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { users } from "../../_shared/schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import bcrypt from "npm:bcryptjs@2.4.3";
import type { Actor } from "../../_shared/auth-middleware.ts";
import type { Database } from "../../_shared/database.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";

export async function changePassword(
    db: Database,
    actor: Actor,
    input: Record<string, unknown>,
) {
    parseRequest(identifierSchema, actor.id);

    const currentPassword = currentPasswordSchema.safeParse(
        input.current_password,
    );

    if (!currentPassword.success) throw new HttpError(403, "Invalid password");

    await db.transaction(async (tx) => {
        const [lockedUser] = await tx
            .select({ id: users.id, password_hash: users.password_hash })
            .from(users)
            .where(
                and(
                    eq(users.id, actor.id),
                    eq(users.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!lockedUser) {
            throw new HttpError(404, "Resource not found");

        }

        if (
            !(await bcrypt.compare(
                currentPassword.data,
                lockedUser.password_hash,
            ))
        ) {
            throw new HttpError(403, "Invalid password");

        }
        const newPassword = parseRequest(newPasswordSchema, input.new_password);

        const passwordHash = await bcrypt.hash(newPassword, 12);

        const [updated] = await tx
            .update(users)
            .set({ password_hash: passwordHash, updated_at: new Date() })
            .where(eq(users.id, lockedUser.id))
            .returning({ id: users.id });

        if (!updated) {
            throw new HttpError(404, "Resource not found");

        }

        const written = await writeAuditLog(tx, actor, {
            action: "auth.password_changed",
            entity_type: "user",
            entity_id: lockedUser.id,
        });

        if (!written) {
            throw new HttpError(404, "Resource not found");

        }
    });

    return { changed: true };

}
