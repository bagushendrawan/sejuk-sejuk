import { sql } from "npm:drizzle-orm@0.45.2";
import { auditLogs } from "./schema.ts";
import type { Transaction } from "./database.ts";

type AuditEntry = {
    action: string;

    entity_type: string;

    entity_id: string;

    order_id?: string | null;

    metadata?: Record<string, unknown>;

};

export async function writeAuditLog(
    tx: Transaction,
    actor: { id: string; company_id: string },
    entry: AuditEntry,
) {
    const [row] = await tx
        .insert(auditLogs)
        .values({
            company_id: actor.company_id,
            actor_id: actor.id,
            actor_type: "user",
            action: entry.action,
            entity_type: entry.entity_type,
            entity_id: entry.entity_id,
            order_id: entry.order_id ?? null,
            metadata: sql`${JSON.stringify(entry.metadata ?? {})}::text::jsonb`,
        })
        .returning({ id: auditLogs.id });

    return Boolean(row);

}
