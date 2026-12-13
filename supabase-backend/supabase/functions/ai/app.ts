import { authorize, type Role } from "../_shared/auth-middleware.ts";
import { z } from "npm:zod@4.6.7";
import type { Database } from "../_shared/database.ts";
import { HttpError } from "../_shared/http-error.ts";
import { createApp } from "../_shared/http-middleware.ts";
import { answerQuestion } from "./chat.ts";
import { type AIRequest, readAIInput } from "./context.ts";
import {
    extractDocument,
    extractDraftReceipt,
    reviewDocument,
} from "./document.ts";
import { boundedBody } from "./provider.ts";
import type { Infer } from "./provider.ts";
import type { ReadAnalytics } from "./reader.ts";
import {
    analyzeJob,
    getJobAnalysis,
    listAlerts,
    reviewFinding,
} from "./supervisor.ts";

export function createAIApp(
    db: Database,
    infer: Infer,
    reader: ReadAnalytics,
    now = () => new Date(),
) {
    const app = createApp();

    const operations = ["admin", "manager"] as const;

    const receipts = ["admin", "technician"] as const;

    const routes: {
        method: string;

        path: string;

        roles: readonly Role[];

        handle: (request: AIRequest) => unknown;

    }[] = [
        {
            method: "POST",
            path: "/ai/insight/analyze",
            roles: operations,
            handle: (request) => answerQuestion(request, reader, now()),
        },
        {
            method: "POST",
            path: "/ai/supervisor/analyze/:id",
            roles: ["manager"],
            handle: analyzeJob,
        },
        {
            method: "GET",
            path: "/ai/supervisor/alerts",
            roles: ["manager"],
            handle: listAlerts,
        },
        {
            method: "GET",
            path: "/ai/supervisor/alerts/:id",
            roles: ["manager"],
            handle: getJobAnalysis,
        },
        {
            method: "PATCH",
            path: "/ai/supervisor/alerts/:id",
            roles: ["manager"],
            handle: reviewFinding,
        },
        {
            method: "POST",
            path: "/ai/document/extract",
            roles: receipts,
            handle: extractDocument,
        },
        {
            method: "POST",
            path: "/ai/document/draft",
            roles: ["technician"],
            handle: extractDraftReceipt,
        },
        {
            method: "POST",
            path: "/ai/document/:id/review",
            roles: receipts,
            handle: reviewDocument,
        },
    ];

    for (const { method, path, roles, handle } of routes) {
        app.on(
            method,
            path,
            authorize(db, roles),
            async (c, next) => {
                c.var.headers.set("Cache-Control", "no-store");

                if (method === "GET") await next();

                else if (path === "/ai/document/draft") {
                    const contentType = c.req.header("Content-Type") ?? "";

                    if (!contentType.startsWith("multipart/form-data"))
                        throw new HttpError(415, "Receipt file required");

                    const bytes = await boundedBody(
                        c.req.raw.body,
                        4 * 1024 * 1024 + 16384,
                        new HttpError(
                            413,
                            "Receipt must be no larger than 4 MB",
                        ),
                    );

                    const form = await new Response(bytes, {
                        headers: { "Content-Type": contentType },
                    }).formData();

                    c.set("input", Object.fromEntries(form));

                    await next();

                } else await readAIInput(c, next);

            },
            async (c) => {
                const { actor, input, requestId, headers } = c.var;

                try {
                    const data = await handle({
                        db,
                        actor,
                        input: input ?? {},
                        id: c.req.param("id") ?? "",
                        infer,
                        signal: c.req.raw.signal,
                    });

                    return Response.json(
                        { data, request_id: requestId },
                        { headers },
                    );

                } catch (error) {
                    if (error instanceof z.ZodError)
                        throw new HttpError(
                            502,
                            "AI returned an invalid result",
                        );

                    throw error;

                }
            },
        );

    }
    return app;

}
