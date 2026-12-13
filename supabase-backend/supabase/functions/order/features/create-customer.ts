import { customers } from "../../_shared/schema.ts";
import { parseRequest } from "../../_shared/request-schema.ts";
import { createCustomerInput } from "../schemas.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function createCustomer({ db, actor, input }: OrderRequest) {
    const customerFields = parseRequest(createCustomerInput, input);

    return db.transaction(async (tx) => {
        const [customer] = await tx
            .insert(customers)
            .values({
                ...customerFields,
                company_id: actor.company_id,
                created_by: actor.id,
            })
            .returning();

        if (
            !customer ||
            !(await writeAuditLog(tx, actor, {
                action: "customer.created",
                entity_type: "customer",
                entity_id: customer.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }
        return customer;

    });

}
