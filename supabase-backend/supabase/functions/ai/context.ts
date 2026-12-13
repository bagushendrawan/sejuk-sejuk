import { lte, or, sql } from "npm:drizzle-orm@0.45.2";
import type { z } from "npm:zod@4.6.7";
import type { MiddlewareHandler } from "npm:hono@4.13.24";
import type { Actor } from "../_shared/auth-middleware.ts";
import type { Database, Transaction } from "../_shared/database.ts";
import { writeAuditLog } from "../_shared/audit-log.ts";
import { HttpError } from "../_shared/http-error.ts";
import { requestBudget } from "../_shared/schema.ts";
import type { RequestContext } from "../_shared/http-middleware.ts";
import { jsonInput } from "./schemas.ts";
import { boundedBody, type Infer } from "./provider.ts";

const AI_REQUEST_LIMIT = 12;

export type AIRequest = {
    db: Database;

    actor: Actor;

    infer: Infer;

    signal: AbortSignal;

    id: string;

    input: Record<string, unknown>;

};

export const readAIInput: MiddlewareHandler<RequestContext> = async (
    c,
    next,
) => {
    if (!c.req.header("Content-Type")?.startsWith("application/json")) {
        throw new HttpError(415, "JSON input required");

    }
    const bytes = await boundedBody(
        c.req.raw.body,
        12_000,
        new HttpError(413, "AI request is too large"),
    );

    const input: unknown = JSON.parse(new TextDecoder().decode(bytes));

    c.set("input", validated(jsonInput, input));

    await next();

};

export function validated<T>(
    schema: z.ZodType<T>,
    input: unknown,
    message = "Invalid AI request",
) {
    const result = schema.safeParse(input);

    if (!result.success) throw new HttpError(400, message);

    return result.data;

}

// Older AI rows may contain a JSON string wrapping the original object.
export function storedJson(value: unknown): unknown {
    return typeof value === "string" ? JSON.parse(value) : value;

}

export async function reserveBudget(db: Database, actor: Actor) {
    const expired = lte(
        requestBudget.window_start,
        sql`now() - interval '1 minute'`,
    );

    const [reserved] = await db
        .insert(requestBudget)
        .values({
            company_id: actor.company_id,
            window_start: sql`now()`,
            requests: 1,
        })
        .onConflictDoUpdate({
            target: requestBudget.company_id,
            set: {
                window_start: sql`case when ${expired} then now() else ${requestBudget.window_start} end`,
                requests: sql`case when ${expired} then 1 else ${requestBudget.requests} + 1 end`,
            },
            setWhere: or(
                sql`${requestBudget.requests} < ${AI_REQUEST_LIMIT}`,
                expired,
            ),
        })
        .returning({ requests: requestBudget.requests });

    if (!reserved)
        throw new HttpError(
            429,
            "Company AI request limit reached; try again shortly",
        );

}

export async function auditAI(
    tx: Transaction,
    actor: Actor,
    action: string,
    entity: { type: "order" | "payment" | "user"; id: string; order?: string },
    metadata: Record<string, unknown>,
) {
    if (
        !(await writeAuditLog(tx, actor, {
            action: "ai." + action,
            entity_type: entity.type,
            entity_id: entity.id,
            order_id: entity.order,
            metadata,
        }))
    )
        throw new HttpError(500, "Audit unavailable");

}
