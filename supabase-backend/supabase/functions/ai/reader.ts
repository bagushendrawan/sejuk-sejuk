import postgres from "npm:postgres@3.4.5";
import { drizzle } from "npm:drizzle-orm@0.45.2/postgres-js";
import { sql } from "npm:drizzle-orm@0.45.2";
import type { Transaction } from "../_shared/database.ts";
import { HttpError } from "../_shared/http-error.ts";

export type ReadAnalytics = <T>(
    company: string,
    signal: AbortSignal,
    run: (tx: Transaction) => Promise<T>,
) => Promise<T>;

export function createReader(): ReadAnalytics {
    const url = Deno.env.get("AI_DATABASE_URL");

    const reader = url
        ? postgres(url, {
              prepare: false,
              max: 2,
              connect_timeout: 4,
              ssl: "require",
          })
        : null;

    return async (company, signal, run) => {
        if (!reader) throw new HttpError(503, "AI analytics is not configured");

        return await scopedRead(reader, company, signal, run);

    };

}

export async function scopedRead<T>(
    reader: postgres.Sql,
    company: string,
    signal: AbortSignal,
    run: (tx: Transaction) => Promise<T>,
) {
    if (signal.aborted) throw new HttpError(499, "AI request canceled");

    try {
        return await drizzle({ client: reader }).transaction(
            async (tx) => {
                const [role] = await tx.execute<{ name: string }>(
                    sql`select current_user as name`,
                );

                if (role.name !== "sejuk_ai_reader")
                    throw new HttpError(
                        503,
                        "AI analytics credentials are invalid",
                    );

                await tx.execute(sql`
                select pg_catalog.set_config('sejuk_ai.company_id', ${company}, true),
                       pg_catalog.set_config('search_path', 'pg_catalog', true),
                       pg_catalog.set_config('timezone', 'Asia/Kuala_Lumpur', true),
                       pg_catalog.set_config('statement_timeout', '4500', true),
                       pg_catalog.set_config('lock_timeout', '1000', true)
            `);

                if (signal.aborted)
                    throw new HttpError(499, "AI request canceled");

                const result = await run(tx);

                if (signal.aborted)
                    throw new HttpError(499, "AI request canceled");

                return result;

            },
            { accessMode: "read only" },
        );

    } catch (error) {
        if (signal.aborted) throw new HttpError(499, "AI request canceled");

        if (error instanceof HttpError) throw error;

        const cause =
            error instanceof Error && error.cause ? error.cause : error;

        const code =
            cause && typeof cause === "object" && "code" in cause
                ? cause.code
                : "";

        throw new HttpError(
            code === "57014" ? 504 : 503,
            code === "57014"
                ? "AI analytics timed out"
                : "AI analytics unavailable",
        );

    }
}
