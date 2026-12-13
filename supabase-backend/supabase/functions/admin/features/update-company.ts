import { parseRequest } from "../../_shared/request-schema.ts";
import { companies } from "../../_shared/schema.ts";
import { updateCompanyInput } from "../schemas.ts";
import { eq } from "npm:drizzle-orm@0.45.2";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function updateCompany({ db, actor, input }: AdminRequest) {
    const changes = parseRequest(updateCompanyInput, input);

    return db.transaction(async (tx) => {
        const [saved] = await tx
            .update(companies)
            .set({ ...changes, updated_at: new Date() })
            .where(eq(companies.id, actor.company_id))
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "company.updated",
                entity_type: "company",
                entity_id: saved.id,
                metadata: changes,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        return saved;

    });

}
