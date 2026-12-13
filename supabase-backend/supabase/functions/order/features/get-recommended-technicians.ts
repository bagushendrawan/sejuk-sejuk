import {
    assignments as assignmentsTable,
    branches as branchesTable,
    orderVersions as orderVersionsTable,
    orders as ordersTable,
    users as usersTable,
} from "../../_shared/schema.ts";
import {
    and,
    eq,
    getTableColumns,
    inArray,
    isNull,
    notExists,
    sql,
} from "npm:drizzle-orm@0.45.2";
import {
    identifierSchema,
    paginationSchema,
    parseRequest,
} from "../../_shared/request-schema.ts";
import { companyBranchIds } from "../../_shared/company-branch-ids.ts";
import { HttpError } from "../../_shared/http-error.ts";
import type { OrderRequest } from "../types.ts";

export async function getRecommendedTechnicians({
    db,
    actor,
    input,
    id,
}: OrderRequest) {
    const { page, limit } = parseRequest(
        paginationSchema,
        input,
        "Invalid pagination",
    );

    parseRequest(identifierSchema, id);

    return db.transaction(async (tx) => {
        const [order] = await tx
            .select({
                ...getTableColumns(ordersTable),
                company_id: sql<string>`${actor.company_id}::text`,
            })
            .from(ordersTable)
            .where(
                and(
                    eq(ordersTable.id, id),
                    inArray(
                        ordersTable.branch_id,
                        companyBranchIds(tx, actor.company_id),
                    ),
                ),
            )
            .for("update");

        if (!order) {
            throw new HttpError(404, "Resource not found");

        }

        const [currentVersion] = await tx
            .select()
            .from(orderVersionsTable)
            .where(eq(orderVersionsTable.id, order.current_version_id));

        if (!currentVersion) {
            throw new HttpError(404, "Resource not found");

        }

        const monday = new Date(
            new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10) +
                "T00:00:00Z",
        );

        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));

        const until = new Date(+monday + 7 * 86400000);

        const week = {
            from: monday.toISOString().slice(0, 10),
            to: until.toISOString().slice(0, 10),
        };

        const assignedToOrder = tx
            .select({ id: assignmentsTable.id })
            .from(assignmentsTable)
            .where(
                and(
                    eq(assignmentsTable.order_id, order.id),
                    eq(assignmentsTable.technician_id, usersTable.id),
                    isNull(assignmentsTable.ended_at),
                ),
            );

        const candidates = await tx
            .select({
                id: usersTable.id,
                name: usersTable.name,
                branch_id: branchesTable.id,
                branch_name: branchesTable.name,
                latitude: branchesTable.latitude,
                longitude: branchesTable.longitude,
            })
            .from(usersTable)
            .innerJoin(
                branchesTable,
                eq(branchesTable.id, usersTable.branch_id),
            )
            .where(
                and(
                    eq(branchesTable.company_id, actor.company_id),
                    eq(usersTable.role, "technician"),
                    eq(usersTable.status, "active"),
                    notExists(assignedToOrder),
                ),
            )
            .orderBy(usersTable.id);

        const technicians = [];

        const { latitude, longitude } = currentVersion;

        const hasLocation = latitude != null && longitude != null;

        for (const candidate of candidates) {
            const jobs = await tx
                .select({
                    order_id: assignmentsTable.order_id,
                    status: assignmentsTable.status,
                    assigned_at: assignmentsTable.assigned_at,
                    ended_at: assignmentsTable.ended_at,
                })
                .from(assignmentsTable)
                .where(eq(assignmentsTable.technician_id, candidate.id));

            const weeklyOrderIds = new Set(
                jobs
                    .filter((job) => {
                        if (job.status === "cancelled" || !job.assigned_at)
                            return false;

                        const date = new Date(
                            +new Date(job.assigned_at) + 8 * 3600000,
                        )
                            .toISOString()
                            .slice(0, 10);

                        return date >= week.from && date < week.to;

                    })
                    .map((job) => job.order_id),
            );

            let distanceKm = null;

            if (
                hasLocation &&
                candidate.latitude != null &&
                candidate.longitude != null
            ) {
                const radians = Math.PI / 180;

                const a =
                    Math.sin(((candidate.latitude - latitude) * radians) / 2) **
                        2 +
                    Math.cos(latitude * radians) *
                        Math.cos(candidate.latitude * radians) *
                        Math.sin(
                            ((candidate.longitude - longitude) * radians) / 2,
                        ) **
                            2;

                distanceKm = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));

            }
            technicians.push({
                id: candidate.id,
                name: candidate.name,
                branch_id: candidate.branch_id,
                branch_name: candidate.branch_name,
                distance_km: distanceKm,
                weekly_jobs: weeklyOrderIds.size,
                active_jobs: jobs.filter(
                    (job) =>
                        job.ended_at == null &&
                        ["assigned", "in_progress"].includes(job.status),
                ).length,
            });

        }
        technicians.sort(
            (a, b) =>
                (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity) ||
                a.weekly_jobs - b.weekly_jobs ||
                a.id.localeCompare(b.id),
        );

        return {
            technicians: technicians.slice((page - 1) * limit, page * limit),
            week,
            location_source: hasLocation ? "service_coordinates" : "unknown",
            meta: { page, limit, total: technicians.length },
        };

    });

}
