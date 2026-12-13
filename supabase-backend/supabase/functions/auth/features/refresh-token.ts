import { HttpError } from "../../_shared/http-error.ts";

export function refreshToken(): never {
    throw new HttpError(
        501,
        "Refresh sessions are not configured; log in again",
    );

}
