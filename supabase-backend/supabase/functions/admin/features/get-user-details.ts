import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { users as usersTable } from "../../_shared/schema.ts";
import { and, eq, getTableColumns, sql } from "npm:drizzle-orm@0.45.2";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function getUserDetails({ db, actor, id }: AdminRequest) {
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

        const { password_hash: _, ...profile } = user;

        return profile;

    });

}
