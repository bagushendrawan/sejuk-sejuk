import { parseRequest } from "../../_shared/request-schema.ts";
import { branches } from "../../_shared/schema.ts";
import { createBranchInput } from "../schemas.ts";
import { validateCoordinates } from "../../_shared/validate-coordinates.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function createBranch({ db, actor, input }: AdminRequest) {
    const branch = parseRequest(createBranchInput, input);

    validateCoordinates(branch.latitude, branch.longitude);

    return db.transaction(async (tx) => {
        const [saved] = await tx
            .insert(branches)
            .values({ ...branch, company_id: actor.company_id })
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "branch.created",
                entity_type: "branch",
                entity_id: saved.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        return saved;

    });

}
