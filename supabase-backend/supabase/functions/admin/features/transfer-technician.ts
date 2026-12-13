import { transferInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    branches as branchesTable,
    users as usersTable,
} from "../../_shared/schema.ts";
import {
    and,
    eq,
    getTableColumns,
    inArray,
    isNull,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function transferTechnician({
    db,
    actor,
    input,
    id,
}: AdminRequest) {
    parseRequest(identifierSchema, id);

    const { branch_id, reason } = parseRequest(transferInput, input);

    return db.transaction(async (tx) => {
        const [user] = await tx
            .select({
                ...getTableColumns(usersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(usersTable)
            .where(
                and(
                    eq(usersTable.id, id),
                    inArray(
                        usersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!user) {
            throw new HttpError(404, "Resource not found");

        }

        if (user.role !== "technician" || user.status !== "active") {
            throw new HttpError(409, "Not an active technician");

        }

        const [branch] = await tx
            .select()
            .from(branchesTable)
            .where(
                and(
                    eq(branchesTable.id, branch_id),
                    eq(branchesTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!branch) {
            throw new HttpError(404, "Resource not found");

        }

        const activeJobs = await tx
            .select({ id: assignmentsTable.id })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.technician_id, user.id),
                    isNull(assignmentsTable.ended_at),
                ),
            )
            .limit(1);

        if (activeJobs.length) {
            throw new HttpError(409, "Technician has active jobs");

        }
        const [saved] = await tx
            .update(usersTable)
            .set({ branch_id, updated_at: new Date() })
            .where(eq(usersTable.id, user.id))
            .returning({
                ...getTableColumns(usersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "technician.transferred",
                entity_type: "user",
                entity_id: user.id,
                metadata: { reason, from: user.branch_id, to: saved.branch_id },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        const { password_hash: _, ...profile } = saved;

        return profile;

    });

}
