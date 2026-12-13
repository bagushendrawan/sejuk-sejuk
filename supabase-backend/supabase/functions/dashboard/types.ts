import type { Actor } from "../_shared/auth-middleware.ts";
import type { Database } from "../_shared/database.ts";

export type DashboardRequest = {
    db: Database;

    actor: Actor;

    input: Record<string, unknown>;

};
