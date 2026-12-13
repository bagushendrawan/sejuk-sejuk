import { HttpError } from "./http-error.ts";

export function getJwtSecret(purpose: "sign" | "verify") {
    const secret = Deno.env.get("APP_JWT_SECRET") ?? "";

    if (secret.length >= 32) return new TextEncoder().encode(secret);

    if (purpose === "verify")
        throw new HttpError(401, "Invalid or expired token");

    throw new HttpError(500, "JWT secret not configured");

}
