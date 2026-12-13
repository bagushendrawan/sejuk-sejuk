import { updateCustomerInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { customers as customersTable } from "../../_shared/schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function updateCustomer({ db, actor, input, id }: OrderRequest) {
    parseRequest(identifierSchema, id);

    const changes = parseRequest(updateCustomerInput, input);

    return db.transaction(async (tx) => {
        const [customer] = await tx
            .select({ id: customersTable.id })
            .from(customersTable)
            .where(
                and(
                    eq(customersTable.id, id),
                    eq(customersTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!customer) {
            throw new HttpError(404, "Resource not found");

        }

        const [saved] = await tx
            .update(customersTable)
            .set({ ...changes, updated_at: new Date() })
            .where(eq(customersTable.id, id))
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "customer.updated",
                entity_type: "customer",
                entity_id: saved.id,
                metadata: changes,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return saved;

    });

}
