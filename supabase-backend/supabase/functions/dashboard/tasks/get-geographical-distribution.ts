import { getGeographyPoints, MAX_MAP_POINTS } from "../queries/get-geography.ts";
import type { DashboardRequest } from "../types.ts";

export async function getGeographicalDistribution(request: DashboardRequest) {
    const { db, input } = request;
    return db.transaction(async tx => {
        const points = await getGeographyPoints(tx, request);
        const features = points.filter(point => point.kind !== null).map(point => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [Number(point.longitude), Number(point.latitude)] },
            properties: point.kind === "branch"
                ? { kind: "branch", id: point.id, label: point.label }
                : { kind: "order", id: point.id, status: point.status },
        }));
        return {
            data: {
                geojson: { type: "FeatureCollection", features },
                omitted_missing_coordinates: points[0].missing_count,
                truncated: points[0].valid_count > MAX_MAP_POINTS,
            },
            meta: {
                task: "7.12", widget_id: "geography", widget_type: "map", title: "Branch and service locations",
                timezone: "Asia/Kuala_Lumpur", filters: { ...input, to_exclusive: input.to ?? null },
                generated_at: new Date().toISOString(),
            },
        };
    });
}
