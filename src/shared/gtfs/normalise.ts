import type { GtfsRow } from "./csv";

export type Tables = Record<string, GtfsRow[]>;

export interface FeedTables {
  name: string;
  agencyId: string;
  tables: Tables;
}

/** GTFS reference column order, so both feeds emerge with one shape. */
export const GTFS_COLUMNS: Record<string, string[]> = {
  "agency.txt": [
    "agency_id",
    "agency_name",
    "agency_url",
    "agency_timezone",
    "agency_phone",
    "agency_lang",
  ],
  "stops.txt": [
    "stop_id",
    "stop_code",
    "stop_name",
    "stop_desc",
    "stop_lat",
    "stop_lon",
  ],
  "routes.txt": [
    "route_id",
    "agency_id",
    "route_short_name",
    "route_long_name",
    "route_type",
    "route_color",
    "route_text_color",
    "category",
  ],
  "trips.txt": [
    "route_id",
    "service_id",
    "trip_id",
    "trip_headsign",
    "direction_id",
    "shape_id",
  ],
  "stop_times.txt": [
    "trip_id",
    "arrival_time",
    "departure_time",
    "stop_id",
    "stop_sequence",
    "stop_headsign",
    "shape_dist_traveled",
  ],
  "shapes.txt": [
    "shape_id",
    "shape_pt_lat",
    "shape_pt_lon",
    "shape_pt_sequence",
    "shape_dist_traveled",
  ],
  "calendar.txt": [
    "service_id",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
    "start_date",
    "end_date",
  ],
  "calendar_dates.txt": ["service_id", "date", "exception_type"],
  "frequencies.txt": [
    "trip_id",
    "start_time",
    "end_time",
    "headway_secs",
    "exact_times",
  ],
};

const ID_COLUMNS: Record<string, string> = {
  "routes.txt": "route_id",
  "stops.txt": "stop_id",
  "trips.txt": "trip_id",
  "shapes.txt": "shape_id",
};

export function normaliseFeed(feed: FeedTables): Tables {
  const stops = feed.tables["stops.txt"] ?? [];
  const stopTimes = feed.tables["stop_times.txt"] ?? [];
  const shapes = feed.tables["shapes.txt"] ?? [];

  const stopNameById = new Map(
    stops.map((row) => [row.stop_id, row.stop_name]),
  );
  const lastStopByTrip = lastStopPerTrip(stopTimes);

  const trips = (feed.tables["trips.txt"] ?? []).map((row) => ({
    ...row,
    trip_headsign:
      row.trip_headsign ||
      stopNameById.get(lastStopByTrip.get(row.trip_id) ?? "") ||
      "",
  }));
  const shapesWithDistance = withShapeDistance(shapes);

  const normalised: Tables = {
    "agency.txt": (feed.tables["agency.txt"] ?? []).map((row) => ({
      ...row,
      agency_id: row.agency_id || feed.agencyId,
    })),
    "stops.txt": stops,
    "routes.txt": (feed.tables["routes.txt"] ?? []).map((row) => ({
      ...row,
      agency_id: row.agency_id || feed.agencyId,
      // mrtfeeder keeps its route name in route_long_name only.
      route_short_name: row.route_short_name || row.route_long_name,
    })),
    "trips.txt": trips,
    "stop_times.txt": withStopTimeDistance(
      stopTimes,
      trips,
      shapesWithDistance,
      stops,
    ),
    "shapes.txt": shapesWithDistance,
    "calendar.txt": feed.tables["calendar.txt"] ?? [],
    "calendar_dates.txt": feed.tables["calendar_dates.txt"] ?? [],
    "frequencies.txt": feed.tables["frequencies.txt"] ?? [],
  };

  for (const [file, columns] of Object.entries(GTFS_COLUMNS)) {
    normalised[file] = (normalised[file] ?? []).map((row) =>
      Object.fromEntries(columns.map((column) => [column, row[column] ?? ""])),
    );
  }

  return normalised;
}

export function mergeFeeds(feeds: FeedTables[]): Tables {
  const normalised = feeds.map((feed) => ({
    name: feed.name,
    tables: normaliseFeed(feed),
  }));

  assertNoIdOverlap(normalised);

  return Object.fromEntries(
    Object.keys(GTFS_COLUMNS).map((file) => [
      file,
      normalised.flatMap((feed) => feed.tables[file] ?? []),
    ]),
  );
}

/**
 * Two feeds become one agency only because their id namespaces provably do not
 * collide. If upstream ever breaks that, fail rather than overwrite rows.
 */
export function assertNoIdOverlap(
  feeds: { name: string; tables: Tables }[],
): void {
  for (const [file, column] of Object.entries(ID_COLUMNS)) {
    const owner = new Map<string, string>();

    for (const feed of feeds) {
      for (const row of feed.tables[file] ?? []) {
        const id = row[column];
        const existing = owner.get(id);

        if (existing && existing !== feed.name) {
          throw new Error(
            `${column} "${id}" appears in both ${existing} and ${feed.name}; the merge would overwrite rows`,
          );
        }

        owner.set(id, feed.name);
      }
    }
  }
}

function lastStopPerTrip(stopTimes: GtfsRow[]): Map<string, string> {
  const highestSequence = new Map<string, number>();
  const lastStop = new Map<string, string>();

  for (const row of stopTimes) {
    const sequence = Number(row.stop_sequence);
    const previous = highestSequence.get(row.trip_id);

    if (previous === undefined || sequence > previous) {
      highestSequence.set(row.trip_id, sequence);
      lastStop.set(row.trip_id, row.stop_id);
    }
  }

  return lastStop;
}

/** Upstream units are kilometres: one 0.0865 step matches 86 m of longitude. */
function withShapeDistance(shapes: GtfsRow[]): GtfsRow[] {
  if (shapes.length === 0 || "shape_dist_traveled" in shapes[0]) return shapes;

  const byShape = new Map<string, GtfsRow[]>();
  for (const row of shapes) {
    const points = byShape.get(row.shape_id) ?? [];
    points.push(row);
    byShape.set(row.shape_id, points);
  }

  return [...byShape.values()].flatMap((points) => {
    points.sort(
      (a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence),
    );

    let travelled = 0;
    return points.map((row, index) => {
      if (index > 0) {
        const previous = points[index - 1];
        travelled += haversineKm(
          Number(previous.shape_pt_lat),
          Number(previous.shape_pt_lon),
          Number(row.shape_pt_lat),
          Number(row.shape_pt_lon),
        );
      }

      return { ...row, shape_dist_traveled: travelled.toFixed(6) };
    });
  });
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371.0088;

  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

interface ShapePoint {
  lat: number;
  lon: number;
  distKm: number;
}

/**
 * A stop's distance along its trip's shape. The search window only moves
 * forward, so a route that doubles back cannot snap a later stop to an earlier
 * pass over the same road.
 */
function withStopTimeDistance(
  stopTimes: GtfsRow[],
  trips: GtfsRow[],
  shapes: GtfsRow[],
  stops: GtfsRow[],
): GtfsRow[] {
  if (stopTimes.length === 0 || "shape_dist_traveled" in stopTimes[0]) {
    return stopTimes;
  }

  const shapeIdByTrip = new Map(
    trips.map((row) => [row.trip_id, row.shape_id]),
  );
  const pointByStop = new Map(
    stops.map((row) => [
      row.stop_id,
      { lat: Number(row.stop_lat), lon: Number(row.stop_lon) },
    ]),
  );

  const rowsByShape = new Map<string, GtfsRow[]>();
  for (const row of shapes) {
    const points = rowsByShape.get(row.shape_id) ?? [];
    points.push(row);
    rowsByShape.set(row.shape_id, points);
  }

  const pathByShape = new Map<string, ShapePoint[]>();
  for (const [shapeId, rows] of rowsByShape) {
    pathByShape.set(
      shapeId,
      rows
        .sort(
          (a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence),
        )
        .map((row) => ({
          lat: Number(row.shape_pt_lat),
          lon: Number(row.shape_pt_lon),
          distKm: Number(row.shape_dist_traveled),
        })),
    );
  }

  const stopTimesByTrip = new Map<string, GtfsRow[]>();
  for (const row of stopTimes) {
    const rows = stopTimesByTrip.get(row.trip_id) ?? [];
    rows.push(row);
    stopTimesByTrip.set(row.trip_id, rows);
  }

  const result: GtfsRow[] = [];

  for (const [tripId, rows] of stopTimesByTrip) {
    const path = pathByShape.get(shapeIdByTrip.get(tripId) ?? "");
    let cursor = 0;

    rows.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));

    for (const row of rows) {
      const stop = pointByStop.get(row.stop_id);

      if (!path || path.length < 2 || !stop) {
        result.push({ ...row, shape_dist_traveled: "" });
        continue;
      }

      const projected = projectForward(stop, path, cursor);
      cursor = projected.segmentIndex;
      result.push({ ...row, shape_dist_traveled: projected.km.toFixed(6) });
    }
  }

  return result;
}

function projectForward(
  point: { lat: number; lon: number },
  path: ShapePoint[],
  fromSegment: number,
): { km: number; segmentIndex: number } {
  let bestIndex = fromSegment;
  let bestFraction = 0;
  let bestDistanceSquared = Infinity;

  // Degrees are compared as ratios only, so no metre conversion is needed.
  for (let index = fromSegment; index < path.length - 1; index += 1) {
    const start = path[index];
    const end = path[index + 1];
    const cosLat = Math.cos(((start.lat + end.lat) / 2) * (Math.PI / 180));
    const segmentX = (end.lon - start.lon) * cosLat;
    const segmentY = end.lat - start.lat;
    const pointX = (point.lon - start.lon) * cosLat;
    const pointY = point.lat - start.lat;
    const lengthSquared = segmentX * segmentX + segmentY * segmentY;
    const fraction =
      lengthSquared === 0
        ? 0
        : Math.min(
            1,
            Math.max(
              0,
              (pointX * segmentX + pointY * segmentY) / lengthSquared,
            ),
          );
    const offX = pointX - fraction * segmentX;
    const offY = pointY - fraction * segmentY;
    const distanceSquared = offX * offX + offY * offY;

    if (distanceSquared < bestDistanceSquared) {
      bestDistanceSquared = distanceSquared;
      bestIndex = index;
      bestFraction = fraction;
    }
  }

  const start = path[bestIndex];
  const end = path[bestIndex + 1];

  return {
    segmentIndex: bestIndex,
    km: start.distKm + bestFraction * (end.distKm - start.distKm),
  };
}
