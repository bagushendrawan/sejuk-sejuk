import {
    getGeographyPoints,
    MAX_MAP_POINTS,
} from "../queries/get-geography.ts";
import type { DashboardRequest } from "../types.ts";

export async function getGeographicalDistribution(request: DashboardRequest) {
    const { db, input } = request;

    return db.transaction(async (tx) => {
        const points = await getGeographyPoints(tx, request);

        const features = points
            .filter((point) => point.kind !== null)
            .map((point) => ({
                type: "Feature",
                geometry: {
                    type: "Point",
                    coordinates: [
                        Number(point.longitude),
                        Number(point.latitude),
                    ],
                },
                properties:
                    point.kind === "branch"
                        ? {
                              kind: "branch",
                              id: point.id,
                              label: point.label,
                              address: point.address,
                          }
                        : {
                              kind: "order",
                              id: point.id,
                              label: point.label,
                              status: point.status,
                              address: point.address,
                              customer_name: point.customer_name,
                              service_type: point.service_type,
                              scheduled_at: point.scheduled_at,
                              quoted_price: point.quoted_price,
                          },
            }));

        return {
            data: {
                geojson: { type: "FeatureCollection", features },
                omitted_missing_coordinates: points[0].missing_count,
                truncated: points[0].valid_count > MAX_MAP_POINTS,
            },
        };

    });

}
