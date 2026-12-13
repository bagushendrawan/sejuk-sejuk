import { parseRequest } from "../../_shared/request-schema.ts";
import { users } from "../../_shared/schema.ts";
import { createUserInput } from "../schemas.ts";
import { branches as branchesTable } from "../../_shared/schema.ts";
import { and, eq } from "npm:drizzle-orm@0.45.2";
import bcrypt from "npm:bcryptjs@2.4.3";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function createUser({ db, actor, input }: AdminRequest) {
    const { password, ...profile } = parseRequest(createUserInput, input);

    return db.transaction(async (tx) => {
        if (profile.role !== "admin") {
            if (!profile.branch_id)
                throw new HttpError(400, "Branch is required");

            const [branch] = await tx
                .select()
                .from(branchesTable)
                .where(
                    and(
                        eq(branchesTable.id, profile.branch_id),
                        eq(branchesTable.company_id, actor.company_id),
                    ),
                )
                .for("update");

            if (!branch) throw new HttpError(404, "Resource not found");

        }

        const [saved] = await tx
            .insert(users)
            .values({
                ...profile,
                company_id: actor.company_id,
                branch_id: profile.role === "admin" ? null : profile.branch_id,
                password_hash: await bcrypt.hash(password, 12),
            })
            .returning();

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "user.created",
                entity_type: "user",
                entity_id: saved.id,
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        const { password_hash: _, ...savedProfile } = saved;

        return { ...savedProfile, company_id: actor.company_id };

    });

}
