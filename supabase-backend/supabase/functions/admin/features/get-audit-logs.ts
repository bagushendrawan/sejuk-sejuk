import {
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { auditLogs, users } from "../../_shared/schema.ts";
import {
    and,
    count,
    desc,
    eq,
    getTableColumns,
    gte,
    lt,
} from "npm:drizzle-orm@0.45.2";
import type { AdminRequest } from "../types.ts";

export async function getAuditLogs({ db, actor, input }: AdminRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    return db.transaction(
        async (tx) => {
            const filters = and(
                eq(auditLogs.company_id, actor.company_id),
                input.actor_id
                    ? eq(auditLogs.actor_id, String(input.actor_id))
                    : undefined,
                input.action
                    ? eq(auditLogs.action, String(input.action))
                    : undefined,
                input.entity_type
                    ? eq(auditLogs.entity_type, String(input.entity_type))
                    : undefined,
                input.order_id
                    ? eq(auditLogs.order_id, String(input.order_id))
                    : undefined,
                typeof input.from === "string"
                    ? gte(
                          auditLogs.created_at,
                          new Date(input.from + "T00:00:00+08:00"),
                      )
                    : undefined,
                typeof input.to === "string"
                    ? lt(
                          auditLogs.created_at,
                          new Date(input.to + "T00:00:00+08:00"),
                      )
                    : undefined,
            );

            const logs = await tx
                .select({
                    ...getTableColumns(auditLogs),
                    actor_name: users.name,
                })
                .from(auditLogs)
                .leftJoin(
                    users,
                    and(
                        eq(users.id, auditLogs.actor_id),
                        eq(users.company_id, actor.company_id),
                    ),
                )
                .where(filters)
                .orderBy(desc(auditLogs.created_at), auditLogs.id)
                .limit(limit)
                .offset((page - 1) * limit);

            const [total] = await tx
                .select({ value: count() })
                .from(auditLogs)
                .where(filters);

            return { logs, meta: { page, limit, total: total.value } };

        },
        { isolationLevel: "repeatable read" },
    );

}
