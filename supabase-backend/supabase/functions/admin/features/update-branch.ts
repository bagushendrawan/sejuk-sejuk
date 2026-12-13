import { updateBranchInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { branches as branchesTable } from "../../_shared/schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import { validateCoordinates } from "../../_shared/validate-coordinates.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function updateBranch({ db, actor, input, id }: AdminRequest) {
    parseRequest(identifierSchema, id);

    const changes = parseRequest(updateBranchInput, input);

    return db.transaction(async (tx) => {
        const [branch] = await tx
            .select()
            .from(branchesTable)
            .where(
                and(
                    eq(branchesTable.id, id),
                    eq(branchesTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!branch) {
            throw new HttpError(404, "Resource not found");

        }

        validateCoordinates(
            changes.latitude === undefined ? branch.latitude : changes.latitude,
            changes.longitude === undefined
                ? branch.longitude
                : changes.longitude,
        );

        const [saved] = await tx
            .update(branchesTable)
            .set({ ...changes, updated_at: new Date() })
            .where(eq(branchesTable.id, branch.id))
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "branch.updated",
                entity_type: "branch",
                entity_id: branch.id,
                metadata: changes,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        return saved;

    });

}
