import { Hono, type MiddlewareHandler } from "npm:hono@4.13.24";
import type { Actor } from "./auth-middleware.ts";
import { errorResponse, HttpError } from "./http-error.ts";
import { jsonObjectSchema, requestSchema } from "./request-schema.ts";

export type RequestContext = {
    Variables: {
        actor: Actor;

        headers: Headers;

        input: Record<string, unknown>;

        requestId: string;

    };

};

export function createApp() {
    const app = new Hono<RequestContext>({
        getPath: (req) => {
            const path = new URL(req.url).pathname
                .replace(/^\/functions\/v1/, "")
                .replace(/\/$/, "");

            // Preserve percent-encoded IDs when Hono decodes route parameters.
            return path.replaceAll("%", "%25") || "/";

        },
    });

    app.use("*", async (c, next) => {
        const requestId = crypto.randomUUID();

        const headers = new Headers({
            Vary: "Origin",
            "Access-Control-Allow-Headers":
                "authorization, apikey, content-type, x-client-info",
            "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
            "X-Request-Id": requestId,
        });

        c.set("requestId", requestId);

        c.set("headers", headers);

        const origin = c.req.header("Origin");

        if (origin) {
            const allowed = (
                Deno.env.get("ALLOWED_ORIGINS") ?? "http://localhost:3000"
            ).split(",");

            if (!allowed.includes(origin))
                throw new HttpError(403, "Origin not allowed");

            headers.set("Access-Control-Allow-Origin", origin);

        }
        if (c.req.method === "OPTIONS")
            return new Response(null, { status: 204, headers });

        if (c.req.method === "HEAD") return c.notFound();

        await next();

    });

    app.notFound((c) =>
        errorResponse(
            new HttpError(404, "Route not found"),
            c.var.headers,
            c.var.requestId,
        ),
    );

    app.onError((error, c) =>
        errorResponse(error, c.var.headers, c.var.requestId),
    );

    return app;

}

export const readInput: MiddlewareHandler<RequestContext> = async (c, next) => {
    const req = c.req.raw;

    let input: Record<string, unknown> = {};

    if (req.method === "GET") {
        input = Object.fromEntries(new URL(req.url).searchParams);

    } else {
        const contentType = req.headers.get("content-type") ?? "";

        if (contentType.includes("multipart/form-data")) {
            input = Object.fromEntries(await req.formData());

        } else if (contentType.includes("application/json")) {
            const body = jsonObjectSchema.safeParse(await req.json());

            if (!body.success) {
                throw new HttpError(400, "Invalid JSON object");

            }
            input = body.data;

        }
    }

    const validation = requestSchema.safeParse(input);

    if (!validation.success)
        throw new HttpError(400, validation.error.issues[0].message);

    if (input.branch && !input.branch_id) input.branch_id = input.branch;

    if (input.technician && !input.technician_id)
        input.technician_id = input.technician;

    c.set("input", input);

    await next();

};
