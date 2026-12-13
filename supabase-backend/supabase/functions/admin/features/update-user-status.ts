import { statusInput } from "../schemas.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    companies as companiesTable,
    users as usersTable,
} from "../../_shared/schema.ts";
import {
    and,
    count,
    eq,
    getTableColumns,
    isNull,
    sql,
} from "npm:drizzle-orm@0.45.2";
import { writeAuditLog } from "../../_shared/audit-log.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function updateUserStatus({ db, actor, input, id }: AdminRequest) {
    parseRequest(identifierSchema, id);

    const { reason, status } = parseRequest(statusInput, input);

    return db.transaction(async (tx) => {
        const [company] = await tx
            .select({ id: companiesTable.id })
            .from(companiesTable)
            .where(eq(companiesTable.id, actor.company_id))
            .for("update");

        if (!company) {
            throw new HttpError(404, "Resource not found");

        }

        const [user] = await tx
            .select({
                ...getTableColumns(usersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(usersTable)
            .where(
                and(
                    eq(usersTable.id, id),
                    eq(usersTable.company_id, actor.company_id),
                ),
            )
            .for("update");

        if (!user) {
            throw new HttpError(404, "Resource not found");

        }

        if (
            user.role === "admin" &&
            user.status === "active" &&
            status !== user.status
        ) {
            const [activeAdmins] = await tx
                .select({ total: count() })
                .from(usersTable)
                .where(
                    and(
                        eq(usersTable.company_id, actor.company_id),
                        eq(usersTable.role, "admin"),
                        eq(usersTable.status, "active"),
                    ),
                );

            if (activeAdmins.total <= 1) {
                throw new HttpError(409, "Cannot remove last active admin");

            }
        }
        if (user.role === "technician" && status !== user.status) {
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
        }

        const [saved] = await tx
            .update(usersTable)
            .set({ status, updated_at: new Date() })
            .where(eq(usersTable.id, user.id))
            .returning({
                ...getTableColumns(usersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            });

        if (
            !saved ||
            !(await writeAuditLog(tx, actor, {
                action: "user.status_changed",
                entity_type: "user",
                entity_id: user.id,
                metadata: { reason },
            }))
        ) {
            throw new HttpError(404, "Resource not found");

        }

        const { password_hash: _, ...profile } = saved;

        return profile;

    });

}
