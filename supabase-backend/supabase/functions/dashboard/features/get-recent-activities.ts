import { and, desc, eq, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { auditLogs, orders, users } from "../../_shared/schema.ts";
import { recentActivityLimit } from "../schemas.ts";
import type { DashboardRequest } from "../types.ts";

export async function getRecentActivities({
    db,
    actor,
    input,
}: DashboardRequest) {
    const limit = parseRequest(
        recentActivityLimit,
        input.limit,
        "Invalid limit",
    );

    return db.transaction(async (tx) => {
        const events = await tx
            .select({
                id: auditLogs.id,
                at: auditLogs.created_at,
                action: auditLogs.action,
                actor_name: users.name,
                summary: auditLogs.action,
                entity_id: auditLogs.entity_id,
            })
            .from(auditLogs)
            .leftJoin(
                users,
                and(
                    eq(users.id, auditLogs.actor_id),
                    eq(users.company_id, actor.company_id),
                ),
            )
            .leftJoin(
                orders,
                and(
                    eq(orders.id, auditLogs.order_id),
                    inArray(
                        orders.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .where(
                and(
                    eq(auditLogs.company_id, actor.company_id),
                    input.branch_id
                        ? eq(orders.branch_id, String(input.branch_id))
                        : undefined,
                    input.branch_id && input.search ? sql`false` : undefined,
                ),
            )
            .orderBy(desc(auditLogs.created_at), auditLogs.id)
            .limit(limit);

        return {
            data: { events },
        };

    });

}
