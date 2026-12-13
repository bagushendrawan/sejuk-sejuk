import { z } from "npm:zod@4.6.7";
import { parseRequest } from "./request-schema.ts";

export const coordinate = (max: number, message = "Invalid coordinate pair") =>
    z
        .union([z.number(), z.string().min(1)], message)
        .transform(Number)
        .pipe(z.number().min(-max, message).max(max, message))
        .nullish();

const coordinatePair = z
    .object({ latitude: coordinate(90), longitude: coordinate(180) })
    .refine(
        ({ latitude, longitude }) =>
            latitude === longitude || (latitude != null && longitude != null),
    );

export function validateCoordinates(latitude: unknown, longitude: unknown) {
    return parseRequest(
        coordinatePair,
        { latitude, longitude },
        "Invalid coordinate pair",
    );

}
