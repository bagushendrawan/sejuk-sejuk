import { z } from "npm:zod@4.6.7";
import { generateText, Output } from "npm:ai@6.0.347";
import { createOpenRouter } from "npm:@openrouter/ai-sdk-provider@2.10.0";
import { HttpError } from "../_shared/http-error.ts";

export type Model = "AI_QUERY_MODEL" | "AI_RESPONSE_MODEL" | "AI_SUPERVISOR_MODEL" | "AI_DOCUMENT_MODEL";
export type ImagePart = { type: "image_url"; image_url: { url: string } };

export type Infer = <T>(options: {
    model: Model;
    system: string;
    input: unknown;
    schema: z.ZodType<T>;
    signal: AbortSignal;
    images?: ImagePart[];
}) => Promise<T>;

export async function boundedBody(body: ReadableStream<Uint8Array> | null, max: number, error: HttpError) {
    if (!body) throw error;
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > max) throw error;
            chunks.push(value);
        }
        const buffer = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
            buffer.set(chunk, offset);
            offset += chunk.byteLength;
        }
        return buffer;
    } finally {
        void reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
}

export function modelName(model: Model) {
    const name = Deno.env.get(model)?.trim() || Deno.env.get("OPENROUTER_MODEL_NAME")?.trim();
    if (!name || !/^[a-z0-9][a-z0-9./:_-]{2,100}$/i.test(name)) {
        throw new HttpError(503, "AI model is not configured");
    }
    return name;
}

let inFlight = 0;

export function openRouter(send: typeof fetch = fetch): Infer {
    return async ({ model, system, input, schema, signal, images }) => {
        const key = Deno.env.get("OPENROUTER_API_KEY");
        if (!key) throw new HttpError(503, "AI provider is not configured");
        const modelId = modelName(model);
        if (inFlight >= 4) throw new HttpError(429, "AI is busy; try again shortly");
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
        const text = JSON.stringify(input);
        if (new TextEncoder().encode(text).byteLength > 24_000) throw new HttpError(413, "AI context is too large");
        inFlight++;
        try {
            const router = createOpenRouter({ apiKey: key, fetch: async (url, init) => {
                const response = await send(url, { ...init, redirect: "error" });
                if (!response.ok) {
                    void response.body?.cancel().catch(() => undefined);
                    throw new HttpError(response.status === 429 ? 429 : 502, "AI provider unavailable");
                }
                const bytes = await boundedBody(response.body, 64_000, new HttpError(502, "AI provider returned an invalid result"));
                const payload = JSON.parse(new TextDecoder().decode(bytes));
                if (payload.choices?.[0]?.message?.refusal) throw new HttpError(502, "AI provider refused the request");
                return new Response(bytes, { status: response.status, headers: response.headers });
            } });
            const result = await generateText({
                model: router.chat(modelId, { provider: { require_parameters: true, data_collection: "deny", zdr: true, allow_fallbacks: false } }),
                system,
                messages: [{ role: "user", content: images?.length
                    ? [{ type: "text", text }, ...images.map(part => ({ type: "image" as const, image: part.image_url.url }))]
                    : text }],
                output: Output.object({ schema }),
                maxOutputTokens: 1200,
                temperature: 0,
                maxRetries: 0,
                abortSignal: deadline,
            });
            if (result.finishReason !== "stop") throw new HttpError(502, "AI provider returned an invalid result");
            return schema.parse(result.output);
        } catch (error) {
            if (deadline.aborted) throw new HttpError(signal.aborted ? 499 : 504, signal.aborted ? "AI request canceled" : "AI provider timed out");
            if (error instanceof HttpError) throw error;
            if (error instanceof Error && error.cause instanceof HttpError) throw error.cause;
            throw new HttpError(502, "AI provider returned an invalid or unavailable result");
        } finally {
            inFlight--;
        }
    };
}
