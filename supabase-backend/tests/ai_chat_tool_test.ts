import { z } from "npm:zod@4.6.7";
import { openRouter } from "../supabase/functions/ai/provider.ts";
import { equal } from "./helpers/ai_assert.ts";

Deno.test("chat falls back to Qwen after an upstream 502 or 429", async () => {
    Deno.env.set("OPENROUTER_API_KEY", "fixture");

    Deno.env.set("AI_QUERY_MODEL", "z-ai/glm-5.3-flash");

    try {
        for (const status of [502, 429]) {
            const models: string[] = [];

            const answer = await openRouter(async (_url, init) => {
                models.push(JSON.parse(String(init?.body)).model);

                if (models.length === 1) return new Response(null, { status });

                return Response.json({
                    id: "fixture",
                    object: "chat.completion",
                    created: 1,
                    model: models[1],
                    choices: [
                        {
                            index: 0,
                            finish_reason: "stop",
                            message: { role: "assistant", content: "Done" },
                        },
                    ],
                });

            })({
                model: "AI_QUERY_MODEL",
                system: "test",
                input: "test",
                schema: z.string(),
                signal: AbortSignal.timeout(5000),
                query: async () => [],
            });

            equal(models, ["z-ai/glm-5.3-flash", "qwen/qwen4-35b-a3b"]);

            equal(answer, "Done");

        }
    } finally {
        Deno.env.delete("OPENROUTER_API_KEY");

        Deno.env.delete("AI_QUERY_MODEL");

    }
});

Deno.test(
    "chat SQL tool returns errors to the model and retries twice",
    async () => {
        Deno.env.set("OPENROUTER_API_KEY", "fixture");

        Deno.env.set("AI_QUERY_MODEL", "fixture/model");

        let requests = 0;

        const messages: unknown[] = [];

        const infer = openRouter(async (_url, init) => {
            const body = JSON.parse(String(init?.body));

            messages.push(body.messages);

            requests++;

            return Response.json({
                id: "fixture",
                object: "chat.completion",
                created: 1,
                model: "fixture/model",
                choices: [
                    {
                        index: 0,
                        finish_reason: "tool_calls",
                        message: {
                            role: "assistant",
                            content: null,
                            tool_calls: [
                                {
                                    id: `call_${requests}`,
                                    type: "function",
                                    function: {
                                        name: "sql",
                                        arguments: JSON.stringify({
                                            query: `SELECT ${requests}`,
                                        }),
                                    },
                                },
                            ],
                        },
                    },
                ],
            });

        });

        try {
            const answer = await infer({
                model: "AI_QUERY_MODEL",
                system: "test",
                input: "test",
                schema: z.string(),
                signal: AbortSignal.timeout(5000),
                query: () => {
                    throw new Error("bad query");

                },
            });

            equal(answer, "Something Went Wrong");

            equal(requests, 3);

            equal(JSON.stringify(messages[1]).includes("bad query"), true);

            equal(JSON.stringify(messages[1]).includes("SELECT 1"), true);

        } finally {
            Deno.env.delete("OPENROUTER_API_KEY");

            Deno.env.delete("AI_QUERY_MODEL");

        }
    },
);

Deno.test(
    "chat returns the model's markdown after a successful query",
    async () => {
        Deno.env.set("OPENROUTER_API_KEY", "fixture");

        Deno.env.set("AI_QUERY_MODEL", "fixture/model");

        let requests = 0;

        const infer = openRouter(async () => {
            requests++;

            const message =
                requests === 1
                    ? {
                          role: "assistant",
                          content: null,
                          tool_calls: [
                              {
                                  id: "call_1",
                                  type: "function",
                                  function: {
                                      name: "sql",
                                      arguments: '{"query":"SELECT 1"}',
                                  },
                              },
                          ],
                      }
                    : { role: "assistant", content: "## Result\n\nOne job." };

            return Response.json({
                id: "fixture",
                object: "chat.completion",
                created: 1,
                model: "fixture/model",
                choices: [
                    {
                        index: 0,
                        finish_reason: requests === 1 ? "tool_calls" : "stop",
                        message,
                    },
                ],
            });

        });

        try {
            const answer = await infer({
                model: "AI_QUERY_MODEL",
                system: "test",
                input: "test",
                schema: z.string(),
                signal: AbortSignal.timeout(5000),
                query: async (statement) => {
                    equal(statement, "SELECT 1");

                    return [{ count: 1 }];

                },
            });

            equal(answer, "## Result\n\nOne job.");

        } finally {
            Deno.env.delete("OPENROUTER_API_KEY");

            Deno.env.delete("AI_QUERY_MODEL");

        }
    },
);
