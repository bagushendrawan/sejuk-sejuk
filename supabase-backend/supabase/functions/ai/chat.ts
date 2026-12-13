import { HttpError } from "../_shared/http-error.ts";
import { analyticsViews, compileSelect, type ViewSchema } from "./chat-sql.ts";
import { type AIRequest, auditAI, reserveBudget, validated } from "./context.ts";
import { chatInput, queryOutput } from "./schemas.ts";
import { chatPrompt } from "./prompts.ts";
import { modelName } from "./provider.ts";
import { boundedQuery, type ReadAnalytics } from "./reader.ts";
import { formatChatRows } from "./chat-format.ts";

export async function answerQuestion({ db, actor, input, signal, infer }: AIRequest, read: ReadAnalytics, insight: boolean, now = new Date()) {
    const { question, history, session_company } = validated(chatInput, input);
    if (session_company !== undefined && session_company !== actor.company_id) {
        throw new HttpError(409, "Company access changed. Sign in again to start a new conversation.");
    }
    if (history?.length && session_company === undefined) throw new HttpError(400, "Conversation history requires a company session");
    await reserveBudget(db, actor);
    const model = modelName("AI_QUERY_MODEL");
    const audit = (metadata: Record<string, unknown>) => db.transaction(tx => auditAI(tx, actor,
        insight ? "insight" : "assistant", { type: "user", id: actor.id }, { ...metadata, model }));
    try {
        const columns = await read(actor.company_id, signal, tx => boundedQuery(tx<{ table_name: string; column_name: string; data_type: string }[]> `
            select table_name, column_name, data_type from information_schema.columns
            where table_schema = 'ai_analytics' and table_name = any(${[...analyticsViews]}::text[]) and column_name <> 'company_id'
            order by table_name, ordinal_position
        `, signal));
        const views: ViewSchema = new Map();
        for (const { table_name, column_name, data_type } of columns) {
            if (!views.has(table_name)) views.set(table_name, new Map());
            views.get(table_name)!.set(column_name, data_type);
        }
        if (!views.size) throw new HttpError(503, "AI analytics views are unavailable");
        const schema = [...views].map(([name, fields]) =>
            "ai_analytics." + name + "(" + [...fields].map(([column, type]) => column + " " + type).join(", ") + ")").join("\n");
        const malaysiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "short" }).format(now);
        const result = queryOutput.parse(await infer({
            model: "AI_QUERY_MODEL", schema: queryOutput, signal,
            system: chatPrompt(malaysiaDate, insight, schema),
            input: { question, history: history ?? [] },
        }));
        if (!result.select) {
            await audit({ status: "unsupported" });
            return { status: "unsupported", answer: "The available company analytics views do not contain enough data to answer that question." };
        }
        const compiled = compileSelect(result.select, views);
        const data = await read(actor.company_id, signal, tx => boundedQuery(
            tx.unsafe<Record<string, unknown>[]>(`SELECT * FROM (${compiled.sql}) AS results LIMIT 21`, compiled.params), signal));
        const truncated = data.length > 20;
        const rows = data.slice(0, 20);
        if (new TextEncoder().encode(JSON.stringify(rows)).byteLength > 24_000) throw new HttpError(422, "The result is too large. Ask for a narrower result.");
        const answer = formatChatRows(rows);
        await audit({ status: "completed", rows: rows.length, truncated });
        return {
            answer: answer + (truncated ? "\n\nShowing the first 20 rows." : "") +
                (insight ? "\n\nCompleted jobs measure throughput. Open work, capacity and job complexity affect workload." : ""),
            status: "completed", rows, truncated,
        };
    } catch (error) {
        await audit({ status: "failed", http_status: error instanceof HttpError ? error.status : 502 });
        throw error;
    }
}
