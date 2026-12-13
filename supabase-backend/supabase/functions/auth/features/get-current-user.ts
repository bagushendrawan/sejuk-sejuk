import { branches, companies, users } from "../../_shared/schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import type { Actor } from "../../_shared/auth-middleware.ts";
import type { Database } from "../../_shared/database.ts";
import { HttpError } from "../../_shared/http-error.ts";

export async function getCurrentUser(db: Database, actor: Actor) {
    return db.transaction(async (tx) => {
        const [user] = await tx
            .select()
            .from(users)
            .where(
                and(
                    eq(users.id, actor.id),
                    eq(users.company_id, actor.company_id),
                    eq(users.status, "active"),
                ),
            );

        if (!user) {
            throw new HttpError(401, "Unauthorized");

        }
        const [branch] = user.branch_id
            ? await tx
                  .select()
                  .from(branches)
                  .where(
                      and(
                          eq(branches.id, user.branch_id),
                          eq(branches.company_id, actor.company_id),
                      ),
                  )
            : [];

        if (user.branch_id && !branch) {
            throw new HttpError(404, "Resource not found");

        }

        const [company] = await tx
            .select()
            .from(companies)
            .where(eq(companies.id, actor.company_id));

        if (!company) {
            throw new HttpError(404, "Resource not found");

        }

        const { password_hash: _, ...safeUser } = user;

        return { user: safeUser, branch: branch ?? null, company };

    });

}
