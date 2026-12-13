import { writeAuditLog } from "../../_shared/audit-log.ts";
import type { Actor } from "../../_shared/auth-middleware.ts";
import type { Database } from "../../_shared/database.ts";
import { HttpError } from "../../_shared/http-error.ts";

export async function logout(db: Database, actor: Actor) {
    await db.transaction(async (tx) => {
        const written = await writeAuditLog(tx, actor, {
            action: "auth.logout",
            entity_type: "user",
            entity_id: actor.id,
        });

        if (!written) {
            throw new HttpError(404, "Resource not found");

        }
    });

    return { logged_out: true, revocation_mode: "client_side" };

}
