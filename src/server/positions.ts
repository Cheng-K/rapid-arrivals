import {
  distanceMetres,
  type GtfsIndex,
  type Stop,
} from "./gtfs-index.ts";
import type { VehiclePosition } from "./poller.ts";

export const NEARBY_RADIUS_M = 2000;

export interface StopVehicle {
  vehicleId: string;
  routeId: string;
  routeShortName: string;
  routeColor: string;
  routeTextColor: string;
  lat: number;
  lon: number;
  bearing: number | null;
  reportedAt: string;
}

export function vehiclesForStop(
  index: GtfsIndex,
  stop: Stop,
  positions: VehiclePosition[],
): StopVehicle[] {
  const routeIds = new Set(index.routeIdsByStop.get(stop.id) ?? []);
  const matched: { distanceM: number; vehicle: StopVehicle }[] = [];

  for (const position of positions) {
    const routeId = position.tripId
      ? index.routeIdByTrip.get(position.tripId)
      : position.routeId;
    const route = routeId ? index.routeById.get(routeId) : undefined;
    if (!route || !routeIds.has(route.id)) continue;

    if (
      position.lat === null ||
      position.lon === null ||
      !Number.isFinite(position.lat) ||
      !Number.isFinite(position.lon) ||
      position.timestamp === null ||
      !Number.isFinite(position.timestamp)
    ) {
      continue;
    }

    const distanceM = distanceMetres(
      position.lat,
      position.lon,
      stop.lat,
      stop.lon,
    );
    if (distanceM > NEARBY_RADIUS_M) continue;

    matched.push({
      distanceM,
      vehicle: {
        vehicleId: position.vehicleId,
        routeId: route.id,
        routeShortName: route.shortName,
        routeColor: route.color,
        routeTextColor: route.textColor,
        lat: position.lat,
        lon: position.lon,
        bearing: position.bearing,
        reportedAt: new Date(position.timestamp * 1000).toISOString(),
      },
    });
  }

  return matched
    .sort((left, right) => left.distanceM - right.distanceM)
    .map(({ vehicle }) => vehicle);
}
