import type { Tables } from "../shared/gtfs/normalise.ts";

export interface Stop {
  id: string;
  name: string;
  code: string;
  desc: string;
  lat: number;
  lon: number;
}

export type RouteMode = "bus" | "lrt" | "mrt" | "mrl" | "brt";

export interface RouteSummary {
  id: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: string;
  mode: RouteMode;
}

export interface GtfsIndex {
  stops: Stop[];
  stopById: Map<string, Stop>;
  routeById: Map<string, RouteSummary>;
  routeIdByTrip: Map<string, string>;
  routeIdsByStop: Map<string, string[]>;
  counts: { stops: number; routes: number; trips: number; stopTimes: number };
  importedAt: string;
}

export function buildIndex(
  tables: Tables,
  importedAt = new Date().toISOString(),
): GtfsIndex {
  const stops: Stop[] = (tables["stops.txt"] ?? []).map((row) => ({
    id: row.stop_id,
    name: row.stop_name,
    code: row.stop_code,
    desc: row.stop_desc,
    lat: Number(row.stop_lat),
    lon: Number(row.stop_lon),
  }));

  const routeById = new Map<string, RouteSummary>(
    (tables["routes.txt"] ?? []).map((row) => [
      row.route_id,
      {
        id: row.route_id,
        shortName: row.route_short_name,
        longName: row.route_long_name,
        color: row.route_color,
        textColor: row.route_text_color,
        mode: routeMode(row.category),
      },
    ]),
  );

  const routeIdByTrip = new Map<string, string>(
    (tables["trips.txt"] ?? []).map((row) => [row.trip_id, row.route_id]),
  );

  const routesByStop = new Map<string, Set<string>>();
  for (const row of tables["stop_times.txt"] ?? []) {
    const routeId = routeIdByTrip.get(row.trip_id);
    if (!routeId) continue;

    const routeIds = routesByStop.get(row.stop_id) ?? new Set<string>();
    routeIds.add(routeId);
    routesByStop.set(row.stop_id, routeIds);
  }

  const routeIdsByStop = new Map(
    [...routesByStop].map(([stopId, routeIds]) => [stopId, [...routeIds]]),
  );

  return {
    stops,
    stopById: new Map(stops.map((stop) => [stop.id, stop])),
    routeById,
    routeIdByTrip,
    routeIdsByStop,
    counts: {
      stops: stops.length,
      routes: routeById.size,
      trips: (tables["trips.txt"] ?? []).length,
      stopTimes: (tables["stop_times.txt"] ?? []).length,
    },
    importedAt,
  };
}

const RAIL_MODES = new Set(["lrt", "mrt", "mrl", "brt"]);

function routeMode(category: string): RouteMode {
  const mode = category.trim().toLowerCase();

  return RAIL_MODES.has(mode) ? (mode as RouteMode) : "bus";
}

export function routesForStop(
  index: GtfsIndex,
  stopId: string,
): RouteSummary[] {
  return (index.routeIdsByStop.get(stopId) ?? [])
    .map((id) => index.routeById.get(id))
    .filter((route) => route !== undefined)
    .sort(
      (left, right) =>
        Number(left.mode === "bus") - Number(right.mode === "bus") ||
        left.shortName.localeCompare(right.shortName, undefined, {
          numeric: true,
        }) ||
        left.id.localeCompare(right.id),
    );
}

export function searchStops(
  index: GtfsIndex,
  query: string,
  limit: number,
): Stop[] {
  const needle = query.trim().toLowerCase();

  return index.stops
    .filter(
      (stop) =>
        stop.name.toLowerCase().includes(needle) ||
        stop.code.toLowerCase().includes(needle) ||
        stop.desc.toLowerCase().includes(needle) ||
        stop.id.includes(needle),
    )
    .slice(0, limit);
}

export function nearestStops(
  index: GtfsIndex,
  lat: number,
  lon: number,
  limit: number,
): (Stop & { distanceM: number })[] {
  return index.stops
    .map((stop) => ({
      ...stop,
      distanceM: Math.round(distanceMetres(lat, lon, stop.lat, stop.lon)),
    }))
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, limit);
}

export function distanceMetres(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusM = 6371008.8;

  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;

  return 2 * earthRadiusM * Math.asin(Math.sqrt(a));
}
