import type { VehicleReport } from "./avl.ts";

export interface Bounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/** Matches the AVL bounding box TransitClock rejects outside of. */
export const KLANG_VALLEY: Bounds = {
  minLat: 2.5,
  maxLat: 4.0,
  minLon: 100.5,
  maxLon: 102.5,
};

export interface DropCounts {
  stale: number;
  future: number;
  malformed: number;
  offMap: number;
  duplicateTrip: number;
}

const MAX_AGE_SECS = 5 * 60;
const MAX_FUTURE_SECS = 2 * 60;

export type CompleteReport = VehicleReport & {
  timestamp: number;
  lat: number;
  lon: number;
};

export interface SanitiseResult {
  reports: VehicleReport[];
  accepted: CompleteReport[];
  dropped: DropCounts;
}

export function sanitiseReports(
  reports: VehicleReport[],
  now: number,
  bounds: Bounds = KLANG_VALLEY,
): SanitiseResult {
  const dropped: DropCounts = {
    stale: 0,
    future: 0,
    malformed: 0,
    offMap: 0,
    duplicateTrip: 0,
  };
  const kept: CompleteReport[] = [];

  for (const report of reports) {
    if (!isComplete(report)) {
      dropped.malformed += 1;
      continue;
    }

    if (now - report.timestamp > MAX_AGE_SECS) {
      dropped.stale += 1;
      continue;
    }

    if (report.timestamp - now > MAX_FUTURE_SECS) {
      dropped.future += 1;
      continue;
    }

    if (isOffMap(report.lat, report.lon, bounds)) {
      dropped.offMap += 1;
      continue;
    }

    // bearing == 0 with speed == 0 means "stopped", not "heading due north".
    kept.push(report.speed === 0 ? { ...report, bearing: null } : report);
  }

  return { reports: dedupeByTrip(kept, dropped), accepted: kept, dropped };
}

function isComplete(report: VehicleReport): report is CompleteReport {
  return (
    report.timestamp !== null &&
    report.lat !== null &&
    report.lon !== null &&
    Number.isFinite(report.timestamp) &&
    Number.isFinite(report.lat) &&
    Number.isFinite(report.lon)
  );
}

function isOffMap(lat: number, lon: number, bounds: Bounds): boolean {
  return (
    (lat === 0 && lon === 0) ||
    lat < bounds.minLat ||
    lat > bounds.maxLat ||
    lon < bounds.minLon ||
    lon > bounds.maxLon
  );
}

/** Two vehicles can claim one trip; the freshest report wins. */
function dedupeByTrip(
  reports: VehicleReport[],
  dropped: DropCounts,
): VehicleReport[] {
  const result: VehicleReport[] = [];
  const indexByTrip = new Map<string, number>();

  for (const report of reports) {
    if (!report.tripId) {
      result.push(report);
      continue;
    }

    const existingIndex = indexByTrip.get(report.tripId);
    if (existingIndex === undefined) {
      indexByTrip.set(report.tripId, result.length);
      result.push(report);
      continue;
    }

    dropped.duplicateTrip += 1;
    const existing = result[existingIndex];
    if ((report.timestamp ?? 0) > (existing?.timestamp ?? 0)) {
      result[existingIndex] = report;
    }
  }

  return result;
}
