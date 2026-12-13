import { amountSchema, parseRequest } from "./request-schema.ts";

export function validateAmount(
    amount: unknown,
    message = "Invalid amount",
): asserts amount is number {
    parseRequest(amountSchema, amount, message);

}
