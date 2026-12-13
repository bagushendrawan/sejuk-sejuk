import { technicianRatings } from "../../_shared/technician-ratings.ts";
import {
    identifierSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import {
    assignments as assignmentsTable,
    users as usersTable,
} from "../../_shared/schema.ts";
import { and, eq, getTableColumns, inArray, sql } from "npm:drizzle-orm@0.45.2";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function getTechnicianDetails({
    db,
    actor,
    input,
    id,
}: AdminRequest) {
    parseRequest(identifierSchema, id);

    return db.transaction(async (tx) => {
        const [technician] = await tx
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

        if (!technician) {
            throw new HttpError(404, "Resource not found");

        }

        if (technician.role !== "technician") {
            throw new HttpError(404, "Technician not found");

        }
        const { password_hash: _, ...profile } = technician;

        const monday = new Date(malaysiaDate(new Date()) + "T00:00:00Z");

        if (!Number.isFinite(+monday)) {
            throw new HttpError(400, "Invalid week");

        }
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));

        const weekStart = monday.toISOString().slice(0, 10);

        const weekEnd = new Date(+monday + 7 * 86400000)
            .toISOString()
            .slice(0, 10);

        const jobs = await tx
            .select()
            .from(assignmentsTable)
            .where(eq(assignmentsTable.technician_id, technician.id));

        const weeklyOrders = new Set(
            jobs
                .filter((assignment) => {
                    if (
                        !assignment.assigned_at ||
                        assignment.status === "cancelled"
                    )
                        return false;

                    const date = malaysiaDate(assignment.assigned_at);

                    return date >= weekStart && date < weekEnd;

                })
                .map((assignment) => assignment.order_id),
        );

        const workload = {
            assigned: jobs.filter(
                (assignment) =>
                    assignment.ended_at == null &&
                    assignment.status === "assigned",
            ).length,
            in_progress: jobs.filter(
                (assignment) =>
                    assignment.ended_at == null &&
                    assignment.status === "in_progress",
            ).length,
            weekly_jobs: weeklyOrders.size,
        };

        const inRange = (value: string | Date | null) => {
            if (!value) return false;

            const date = malaysiaDate(value);

            return (
                (!input.from || date >= String(input.from)) &&
                (!input.to || date < String(input.to))
            );

        };

        const assignments = await tx
            .select()
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.technician_id, technician.id),
                    eq(assignmentsTable.status, "completed"),
                ),
            );

        const completed = assignments.filter((assignment) =>
            inRange(assignment.completed_at),
        );

        const durations = completed
            .filter(
                (assignment) =>
                    assignment.started_at &&
                    assignment.completed_at &&
                    +new Date(assignment.completed_at) >=
                        +new Date(assignment.started_at),
            )
            .map(
                (assignment) =>
                    (+new Date(assignment.completed_at!) -
                        +new Date(assignment.started_at!)) /
                    60000,
            );

        const ratings = await technicianRatings(
            tx,
            actor.company_id,
            technician.id,
        );

        const scores = ratings
            .filter((rating) => inRange(rating.created_at))
            .map((rating) => Number(rating.score));

        const performance = {
            completed_jobs: completed.length,
            avg_duration_minutes: mean(durations),
            duration_samples: durations.length,
            avg_rating: mean(scores),
            rating_samples: scores.length,
        };

        return { profile, workload, performance };

    });

}

function malaysiaDate(value: string | Date) {
    return new Date(+new Date(value) + 8 * 3600000).toISOString().slice(0, 10);

}

function mean(values: number[]) {
    return values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null;

}
