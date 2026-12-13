import type { Actor } from "../_shared/auth-middleware.ts";
import type { Database } from "../_shared/database.ts";

export type ReviewRequest = {
    db: Database;

    actor: Actor;

    input: Record<string, unknown>;

    id: string;

};
