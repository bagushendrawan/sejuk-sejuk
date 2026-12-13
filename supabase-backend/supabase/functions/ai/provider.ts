import { z } from "npm:zod@4.6.7";
import { generateText, Output, tool, stepCountIs } from "npm:ai@6.0.347";
import { createOpenRouter } from "npm:@openrouter/ai-sdk-provider@2.10.0";
import { HttpError } from "../_shared/http-error.ts";

export type Model =
    | "AI_QUERY_MODEL"
    | "AI_RESPONSE_MODEL"
    | "AI_SUPERVISOR_MODEL"
    | "AI_DOCUMENT_MODEL";

export type ImagePart = { type: "image_url"; image_url: { url: string } };

export type Infer = <T>(options: {
    model: Model;

    system: string;

    input: unknown;

    schema: z.ZodType<T>;

    signal: AbortSignal;

    images?: ImagePart[];

    query?: (sql: string) => Promise<unknown>;

}) => Promise<T>;

export async function boundedBody(
    body: ReadableStream<Uint8Array> | null,
    max: number,
    error: HttpError,
) {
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
    const name =
        Deno.env.get(model)?.trim() ||
        Deno.env.get("OPENROUTER_MODEL_NAME")?.trim() ||
        "z-ai/glm-5.3-flash";

    if (!name || !/^[a-z0-9][a-z0-9./:_-]{2,100}$/i.test(name)) {
        throw new HttpError(503, "AI model is not configured");

    }
    return name;

}

const MAX_IN_FLIGHT = 4;

const REQUEST_TIMEOUT_MS = 20_000;

const MAX_CONTEXT_BYTES = 24_000;

const MAX_RESPONSE_BYTES = 64_000;

const MAX_TOOL_STEPS = 10;

const MAX_QUERY_FAILURES = 3;

const MAX_OUTPUT_TOKENS = 1200;

let inFlight = 0;

export function openRouter(send: typeof fetch = fetch): Infer {
    return async ({ model, system, input, schema, signal, images, query }) => {
        const key = Deno.env.get("OPENROUTER_API_KEY");

        if (!key) throw new HttpError(503, "AI provider is not configured");

        const modelId = modelName(model);

        if (inFlight >= MAX_IN_FLIGHT)
            throw new HttpError(429, "AI is busy; try again shortly");

        const deadline = AbortSignal.any([
            signal,
            AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ]);

        const text = JSON.stringify(input);

        if (new TextEncoder().encode(text).byteLength > MAX_CONTEXT_BYTES)
            throw new HttpError(413, "AI context is too large");

        inFlight++;

        try {
            const router = createOpenRouter({
                apiKey: key,
                fetch: async (url, init) => {
                    const response = await send(url, {
                        ...init,
                        redirect: "error",
                    });

                    if (!response.ok) {
                        void response.body?.cancel().catch(() => undefined);

                        throw new HttpError(
                            response.status === 429 ? 429 : 502,
                            "AI provider unavailable",
                        );

                    }
                    const bytes = await boundedBody(
                        response.body,
                        MAX_RESPONSE_BYTES,
                        new HttpError(
                            502,
                            "AI provider returned an invalid result",
                        ),
                    );

                    const payload = JSON.parse(new TextDecoder().decode(bytes));

                    if (payload.choices?.[0]?.message?.refusal)
                        throw new HttpError(
                            502,
                            "AI provider refused the request",
                        );

                    return new Response(bytes, {
                        status: response.status,
                        headers: response.headers,
                    });

                },
            });

            const fallbackModel = "qwen/qwen4-35b-a3b";

            const withFallback = async <T>(
                generate: (name: string) => Promise<T>,
            ): Promise<T> => {
                try {
                    return await generate(modelId);

                } catch (error) {
                    const upstream =
                        error instanceof HttpError
                            ? error
                            : error instanceof Error
                              ? error.cause
                              : undefined;

                    if (
                        modelId === fallbackModel ||
                        deadline.aborted ||
                        !(upstream instanceof HttpError) ||
                        ![429, 502].includes(upstream.status)
                    )
                        throw error;

                    return await generate(fallbackModel);

                }
            };

            if (query) {
                let failures = 0;

                const result = await withFallback((name) =>
                    generateText({
                        model: router.chat(name, {
                            provider: {
                                require_parameters: true,
                                data_collection: "deny",
                                zdr: true,
                                allow_fallbacks: false,
                            },
                        }),
                        system,
                        prompt: text,
                        tools: {
                            sql: tool({
                                description: "Query the database with SQL",
                                inputSchema: z.object({ query: z.string() }),
                                execute: async ({
                                    query: statement,
                                }: {
                                    query: string;

                                }) => {
                                    try {
                                        const rows = await query(statement);

                                        failures = 0;

                                        return rows;

                                    } catch (error) {
                                        failures++;

                                        return {
                                            query: statement,
                                            error:
                                                error instanceof Error
                                                    ? error.message
                                                    : String(error),
                                        };

                                    }
                                },
                            }),
                        },
                        stopWhen: [
                            stepCountIs(MAX_TOOL_STEPS),
                            () => failures >= MAX_QUERY_FAILURES,
                        ],
                        maxOutputTokens: MAX_OUTPUT_TOKENS,
                        temperature: 0,
                        maxRetries: 0,
                        abortSignal: deadline,
                    }),
                );

                return schema.parse(
                    failures >= MAX_QUERY_FAILURES || !result.text
                        ? "Something Went Wrong"
                        : result.text,
                );

            }
            const generate = (name: string) =>
                generateText({
                    model: router.chat(name, {
                        provider: {
                            require_parameters: true,
                            data_collection: "deny",
                            zdr: true,
                            allow_fallbacks: false,
                        },
                    }),
                    system,
                    messages: [
                        {
                            role: "user",
                            content: images?.length
                                ? [
                                      { type: "text", text },
                                      ...images.map((part) => ({
                                          type: "image" as const,
                                          image: part.image_url.url,
                                      })),
                                  ]
                                : text,
                        },
                    ],
                    output: Output.object({ schema }),
                    maxOutputTokens: MAX_OUTPUT_TOKENS,
                    temperature: 0,
                    maxRetries: 0,
                    abortSignal: deadline,
                });

            return await withFallback(async (name) => {
                const result = await generate(name);

                if (result.finishReason !== "stop")
                    throw new HttpError(
                        502,
                        "AI provider returned an invalid result",
                    );

                return schema.parse(result.output);

            });

        } catch (error) {
            if (deadline.aborted)
                throw new HttpError(
                    signal.aborted ? 499 : 504,
                    signal.aborted
                        ? "AI request canceled"
                        : "AI provider timed out",
                );

            if (error instanceof HttpError) throw error;

            if (error instanceof Error && error.cause instanceof HttpError)
                throw error.cause;

            throw new HttpError(
                502,
                "AI provider returned an invalid or unavailable result",
            );

        } finally {
            inFlight--;

        }
    };

}
