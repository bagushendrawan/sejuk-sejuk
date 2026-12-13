import { sql } from "npm:drizzle-orm@0.45.2";
import { z } from "npm:zod@4.6.7";
import { HttpError } from "../_shared/http-error.ts";
import { analyticsViews } from "./chat-sql.ts";
import {
    type AIRequest,
    auditAI,
    reserveBudget,
    validated,
} from "./context.ts";
import { chatInput } from "./schemas.ts";
import { chatPrompt } from "./prompts.ts";
import { modelName } from "./provider.ts";
import type { ReadAnalytics } from "./reader.ts";

export async function answerQuestion(
    { db, actor, input, signal, infer }: AIRequest,
    read: ReadAnalytics,
    now = new Date(),
) {
    const { question, history, session_company } = validated(chatInput, input);

    if (session_company !== undefined && session_company !== actor.company_id) {
        throw new HttpError(
            409,
            "Company access changed. Sign in again to start a new conversation.",
        );

    }
    if (history?.length && session_company === undefined)
        throw new HttpError(
            400,
            "Conversation history requires a company session",
        );

    await reserveBudget(db, actor);

    const model = modelName("AI_QUERY_MODEL");

    const audit = (status: string) =>
        db.transaction((tx) =>
            auditAI(
                tx,
                actor,
                "insight",
                { type: "user", id: actor.id },
                { status, model },
            ),
        );

    try {
        const columns = await read(actor.company_id, signal, (tx) =>
            tx.execute<{
                table_name: string;

                column_name: string;

                data_type: string;

            }>(sql`
            select table_name, column_name, data_type from information_schema.columns
            where table_schema = 'ai_analytics' and table_name in (${sql.join(
                analyticsViews.map((view) => sql`${view}`),
                sql`, `,
            )}) and column_name <> 'company_id'
            order by table_name, ordinal_position
        `),
        );

        const schema = columns
            .map(
                (c) =>
                    `ai_analytics.${c.table_name}.${c.column_name} ${c.data_type}`,
            )
            .join("\n");

        if (!schema)
            throw new HttpError(503, "AI analytics views are unavailable");

        const answer = await infer({
            model: "AI_QUERY_MODEL",
            schema: z.string(),
            signal,
            system: chatPrompt(now.toISOString(), schema),
            input: { question, history: history ?? [] },
            query: async (statement) => {
                return await read(actor.company_id, signal, async (tx) => {
                    try {
                        return await tx.execute(sql.raw(statement));

                    } catch (error) {
                        throw new HttpError(
                            422,
                            error instanceof Error
                                ? error.message
                                : String(error),
                        );

                    }
                });

            },
        });

        await audit("completed");

        return { answer };

    } catch (error) {
        await audit("failed");

        throw error;

    }
}
