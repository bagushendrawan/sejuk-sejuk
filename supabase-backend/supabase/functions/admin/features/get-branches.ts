import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { branches as branchesTable } from "../../_shared/schema.ts";
import { and, count, eq, ilike, or } from "npm:drizzle-orm@0.45.2";
import type { AdminRequest } from "../types.ts";

export async function getBranches({ db, actor, input }: AdminRequest) {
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
                eq(branchesTable.company_id, actor.company_id),
                search
                    ? or(
                          ilike(branchesTable.name, pattern),
                          ilike(branchesTable.address, pattern),
                          ilike(branchesTable.state, pattern),
                          ilike(branchesTable.district, pattern),
                      )
                    : undefined,
            );

            const branches = await tx
                .select()
                .from(branchesTable)
                .where(filters)
                .orderBy(branchesTable.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(branchesTable)
                .where(filters);

            return {
                branches,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
