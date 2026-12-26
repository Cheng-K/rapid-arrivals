import type { GtfsRow } from "../shared/gtfs/csv.ts";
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

export interface RouteStop extends Stop {
  sequence: number;
}

export interface RoutePattern {
  directionId: string;
  headsign: string;
  loop: boolean;
  stops: RouteStop[];
}

export interface RouteListItem extends RouteSummary {
  agencyId: string;
  directionCount: number;
  stopCount: number;
}

export interface GtfsIndex {
  stops: Stop[];
  stopById: Map<string, Stop>;
  routeById: Map<string, RouteSummary>;
  routeIdByTrip: Map<string, string>;
  agencyIdByRoute: Map<string, string>;
  routeIdsByStop: Map<string, string[]>;
  patternsByRoute: Map<string, RoutePattern[]>;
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

  const stopById = new Map(stops.map((stop) => [stop.id, stop]));

  const routeRows = tables["routes.txt"] ?? [];
  const routeById = new Map<string, RouteSummary>(
    routeRows.map((row) => [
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
  const agencyIdByRoute = new Map(
    routeRows.map((row) => [row.route_id, row.agency_id]),
  );

  const tripById = new Map(
    (tables["trips.txt"] ?? []).map((row) => [row.trip_id, row]),
  );
  const routeIdByTrip = new Map(
    (tables["trips.txt"] ?? []).map((row) => [row.trip_id, row.route_id]),
  );

  const routesByStop = new Map<string, Set<string>>();
  const stopTimesByTrip = new Map<string, GtfsRow[]>();

  for (const row of tables["stop_times.txt"] ?? []) {
    const routeId = tripById.get(row.trip_id)?.route_id;
    if (routeId) {
      const routeIds = routesByStop.get(row.stop_id) ?? new Set<string>();
      routeIds.add(routeId);
      routesByStop.set(row.stop_id, routeIds);
    }

    const rows = stopTimesByTrip.get(row.trip_id) ?? [];
    rows.push(row);
    stopTimesByTrip.set(row.trip_id, rows);
  }

  const routeIdsByStop = new Map(
    [...routesByStop].map(([stopId, routeIds]) => [stopId, [...routeIds]]),
  );

  return {
    stops,
    stopById,
    routeById,
    routeIdByTrip,
    agencyIdByRoute,
    routeIdsByStop,
    patternsByRoute: buildPatterns(
      routeById,
      tripById,
      stopTimesByTrip,
      stopById,
    ),
    counts: {
      stops: stops.length,
      routes: routeById.size,
      trips: (tables["trips.txt"] ?? []).length,
      stopTimes: (tables["stop_times.txt"] ?? []).length,
    },
    importedAt,
  };
}

interface PatternDraft {
  directionId: string;
  stopKey: string;
  stopIds: string[];
  headsigns: Map<string, number>;
}

function buildPatterns(
  routeById: Map<string, RouteSummary>,
  tripById: Map<string, GtfsRow>,
  stopTimesByTrip: Map<string, GtfsRow[]>,
  stopById: Map<string, Stop>,
): Map<string, RoutePattern[]> {
  const draftsByRoute = new Map<string, Map<string, PatternDraft>>();

  for (const [tripId, rows] of stopTimesByTrip) {
    const trip = tripById.get(tripId);
    if (!trip) continue;

    rows.sort(
      (left, right) => Number(left.stop_sequence) - Number(right.stop_sequence),
    );
    const stopIds = rows.map((row) => row.stop_id);
    const stopKey = stopIds.join(",");
    const routeDrafts =
      draftsByRoute.get(trip.route_id) ?? new Map<string, PatternDraft>();
    const key = `${trip.direction_id}\u0000${stopKey}`;
    const draft = routeDrafts.get(key) ?? {
      directionId: trip.direction_id,
      stopKey,
      stopIds,
      headsigns: new Map<string, number>(),
    };
    const headsign = trip.trip_headsign.trim();
    if (headsign) {
      draft.headsigns.set(headsign, (draft.headsigns.get(headsign) ?? 0) + 1);
    }
    routeDrafts.set(key, draft);
    draftsByRoute.set(trip.route_id, routeDrafts);
  }

  const patternsByRoute = new Map<string, RoutePattern[]>();

  for (const routeId of routeById.keys()) {
    const drafts = [...(draftsByRoute.get(routeId)?.values() ?? [])];
    drafts.sort(
      (left, right) =>
        left.directionId.localeCompare(right.directionId) ||
        left.stopKey.localeCompare(right.stopKey),
    );
    patternsByRoute.set(
      routeId,
      drafts.map((draft) => toRoutePattern(draft, stopById)),
    );
  }

  return patternsByRoute;
}

function toRoutePattern(
  draft: PatternDraft,
  stopById: Map<string, Stop>,
): RoutePattern {
  const stops = draft.stopIds
    .map((stopId) => stopById.get(stopId))
    .filter((stop): stop is Stop => stop !== undefined)
    .map((stop, index) => ({ ...stop, sequence: index + 1 }));
  const lastStopId = draft.stopIds[draft.stopIds.length - 1] ?? "";

  return {
    directionId: draft.directionId,
    headsign:
      mostFrequent(draft.headsigns) || stopById.get(lastStopId)?.name || "",
    loop:
      draft.stopIds.length > 1 &&
      draft.stopIds[0] === draft.stopIds[draft.stopIds.length - 1],
    stops,
  };
}

function mostFrequent(counts: Map<string, number>): string {
  let best = "";
  let bestCount = 0;

  for (const [value, count] of counts) {
    if (
      count > bestCount ||
      (count === bestCount && value.localeCompare(best) < 0)
    ) {
      best = value;
      bestCount = count;
    }
  }

  return best;
}

const RAIL_MODES = new Set(["lrt", "mrt", "mrl", "brt"]);
const ROUTE_MODES = new Set(["bus", ...RAIL_MODES]);

function routeMode(category: string): RouteMode {
  const mode = category.trim().toLowerCase();

  return RAIL_MODES.has(mode) ? (mode as RouteMode) : "bus";
}

export function parseRouteMode(value: string): RouteMode | undefined {
  const mode = value.trim().toLowerCase();

  return ROUTE_MODES.has(mode) ? (mode as RouteMode) : undefined;
}

export function routesForStop(
  index: GtfsIndex,
  stopId: string,
): RouteSummary[] {
  return (index.routeIdsByStop.get(stopId) ?? [])
    .map((id) => index.routeById.get(id))
    .filter((route) => route !== undefined)
    .sort(compareRoutes);
}

export interface RouteListQuery {
  q?: string;
  mode?: RouteMode;
}

export function listRoutes(
  index: GtfsIndex,
  query: RouteListQuery = {},
): RouteListItem[] {
  const needle = query.q?.trim().toLowerCase() ?? "";

  return [...index.routeById.values()]
    .filter(
      (route) =>
        !needle ||
        route.shortName.toLowerCase().includes(needle) ||
        route.longName.toLowerCase().includes(needle) ||
        route.id.toLowerCase().includes(needle),
    )
    .filter((route) => query.mode === undefined || route.mode === query.mode)
    .map((route) => routeListItem(index, route))
    .sort(compareRoutes);
}

export function routeDetail(
  index: GtfsIndex,
  id: string,
): { route: RouteListItem; patterns: RoutePattern[] } | undefined {
  const route = index.routeById.get(id);
  if (!route) return undefined;

  return {
    route: routeListItem(index, route),
    patterns: index.patternsByRoute.get(id) ?? [],
  };
}

function routeListItem(index: GtfsIndex, route: RouteSummary): RouteListItem {
  const patterns = index.patternsByRoute.get(route.id) ?? [];

  return {
    ...route,
    agencyId: index.agencyIdByRoute.get(route.id) ?? "",
    directionCount: new Set(patterns.map((pattern) => pattern.directionId))
      .size,
    stopCount: patterns.reduce(
      (longest, pattern) => Math.max(longest, pattern.stops.length),
      0,
    ),
  };
}

function compareRoutes(left: RouteSummary, right: RouteSummary): number {
  return (
    Number(left.mode === "bus") - Number(right.mode === "bus") ||
    left.shortName.localeCompare(right.shortName, undefined, {
      numeric: true,
    }) ||
    left.id.localeCompare(right.id)
  );
}

export function isRailStop(index: GtfsIndex, stopId: string): boolean {
  return (index.routeIdsByStop.get(stopId) ?? []).some((routeId) => {
    const route = index.routeById.get(routeId);

    return route !== undefined && RAIL_MODES.has(route.mode);
  });
}


export function searchStops(
  index: GtfsIndex,
  query: string,
  limit: number,
): Stop[] {
  const needle = query.trim().toLowerCase();

  return index.stops
    .filter((stop) => matchesStop(stop, needle))
    .slice(0, limit);
}

export function searchFareStops(
  index: GtfsIndex,
  query: string,
  limit: number,
): Stop[] {
  const needle = query.trim().toLowerCase();

  return index.stops
    .filter((stop) => isRailStop(index, stop.id) && matchesStop(stop, needle))
    .slice(0, limit);
}

function matchesStop(stop: Stop, needle: string): boolean {
  return (
    stop.name.toLowerCase().includes(needle) ||
    stop.code.toLowerCase().includes(needle) ||
    stop.desc.toLowerCase().includes(needle) ||
    stop.id.toLowerCase().includes(needle)
  );
}

export function nearestStops(
  index: GtfsIndex,
  lat: number,
  lon: number,
  limit: number,
  kind?: "rail" | "bus",
): (Stop & { distanceM: number })[] {
  return index.stops
    .filter((stop) => {
      if (kind === undefined) return true;

      const rail = isRailStop(index, stop.id);

      return kind === "rail" ? rail : !rail;
    })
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
