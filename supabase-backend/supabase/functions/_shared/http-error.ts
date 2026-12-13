import { DrizzleQueryError } from "npm:drizzle-orm@0.45.2";
import { errors } from "npm:jose@5.9.6";

export class HttpError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);

    }
}

export function errorResponse(
    cause: unknown,
    headers: HeadersInit,
    requestId: string,
) {
    if (cause instanceof DrizzleQueryError && cause.cause) cause = cause.cause;

    const code =
        cause && typeof cause === "object" && "code" in cause
            ? String(cause.code)
            : "";

    let status = 500;

    let message = "Internal server error";

    if (cause instanceof HttpError) {
        status = cause.status;

        if (status !== 500) message = cause.message;

    } else if (cause instanceof errors.JOSEError) {
        status = 401;

        message = "Invalid or expired token";

    } else if (
        cause instanceof SyntaxError ||
        ["23502", "23503", "23505", "23514", "22P02", "22007"].includes(code)
    ) {
        status = code === "23505" ? 409 : 400;

        message = "Invalid or conflicting request";

    }

    if (status === 500) {
        console.error(
            "Request failed",
            requestId,
            code || (cause instanceof Error ? cause.name : "Error"),
        );

    }
    return Response.json(
        { error: { message }, request_id: requestId },
        { status, headers },
    );

}
