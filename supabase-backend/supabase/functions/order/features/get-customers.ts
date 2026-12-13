import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { customers as customersTable } from "../../_shared/schema.ts";
import { and, count, eq, ilike, or } from "npm:drizzle-orm@0.45.2";
import type { OrderRequest } from "../types.ts";

export async function getCustomers({ db, actor, input }: OrderRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const search = String(input.search ?? "").toLowerCase();

            const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;

            const filters = and(
                eq(customersTable.company_id, actor.company_id),
                search
                    ? or(
                          ilike(customersTable.name, pattern),
                          ilike(customersTable.phone, pattern),
                          ilike(customersTable.address, pattern),
                      )
                    : undefined,
            );

            const customers = await tx
                .select()
                .from(customersTable)
                .where(filters)
                .orderBy(customersTable.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(customersTable)
                .where(filters);

            return {
                customers,
                meta: { page, limit, total: total.value },
            };

        },
        { isolationLevel: "repeatable read" },
    );

}
