import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { users as usersTable } from "../../_shared/schema.ts";
import {
    and,
    count,
    eq,
    getTableColumns,
    ilike,
    or,
    sql,
} from "npm:drizzle-orm@0.45.2";
import type { AdminRequest } from "../types.ts";

export async function getUsers({ db, actor, input }: AdminRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const search = String(input.search || "").toLowerCase();

            const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;

            const filters = and(
                eq(usersTable.company_id, actor.company_id),
                input.branch_id
                    ? eq(usersTable.branch_id, String(input.branch_id))
                    : undefined,
                input.role
                    ? sql`${usersTable.role}::text = ${String(input.role)}`
                    : undefined,
                input.status
                    ? sql`${usersTable.status}::text = ${String(input.status)}`
                    : undefined,
                search
                    ? or(
                          ilike(usersTable.name, pattern),
                          ilike(usersTable.email, pattern),
                      )
                    : undefined,
            );

            const { password_hash: _, ...profileColumns } =
                getTableColumns(usersTable);

            const users = await tx
                .select({
                    ...profileColumns,
                    company_id: sql<string>`${actor.company_id}::text`,
                })
                .from(usersTable)
                .where(filters)
                .orderBy(usersTable.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(usersTable)
                .where(filters);

            return {
                users,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
