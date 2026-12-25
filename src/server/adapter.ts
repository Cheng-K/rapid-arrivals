import type { Schedule, ScheduledRow } from "../shared/gtfs/schedule.ts";

export interface ArrivalRow {
  routeId: string;
  routeShortName: string;
  routeColor: string;
  routeTextColor: string;
  directionId: string;
  headsign: string;
  provenance: "live" | "scheduled" | "scheduled_headway";
  etaSec: number | null;
  ageSec: number | null;
  vehicleId?: string;
  headwaySec?: number;
  serviceStart?: string;
  serviceEnd?: string;
}

export interface LivePrediction {
  routeId: string;
  routeShortName: string;
  directionId: string;
  headsign: string;
  /** Absolute epoch seconds, as TransitClock reports it. */
  time: number;
  vehicleId: string;
}

export interface TransitClockSource {
  predictions(stopId: string): Promise<LivePrediction[]>;
}

export interface AdapterDeps {
  schedule: Schedule;
  transitclock?: TransitClockSource;
  now: () => Date;
  ageForVehicle?: (vehicleId: string) => number | null;
  routeColors?: (
    routeId: string,
  ) => { color: string; textColor: string } | undefined;
}

const DEFAULT_LIMIT = 6;

export async function arrivalsForStop(
  deps: AdapterDeps,
  stopId: string,
  limit = DEFAULT_LIMIT,
): Promise<ArrivalRow[]> {
  const now = deps.now();
  const nowSec = Math.floor(now.getTime() / 1000);
  const live = await liveRows(deps, stopId, nowSec);
  const scheduled = deps.schedule.arrivalsAt(stopId, now, limit);

  // A live row beats a scheduled row for the same route and direction.
  const seen = new Set(live.map((row) => `${row.routeId}|${row.directionId}`));
  const merged: ArrivalRow[] = [
    ...live,
    ...scheduled
      .filter((row) => !seen.has(`${row.routeId}|${row.directionId}`))
      .map((row) => ({ ...row, ageSec: null })),
  ];

  return merged.slice(0, limit);
}

async function liveRows(
  deps: AdapterDeps,
  stopId: string,
  nowSec: number,
): Promise<ArrivalRow[]> {
  if (!deps.transitclock) return [];

  try {
    const predictions = await deps.transitclock.predictions(stopId);
    const rows = predictions
      .map((prediction) => ({
        prediction,
        etaSec: prediction.time - nowSec,
      }))
      .filter(({ etaSec }) => etaSec >= 0)
      .map(({ prediction, etaSec }) => toRow(prediction, etaSec, deps))
      .sort((left, right) => (left.etaSec ?? 0) - (right.etaSec ?? 0));

    return dedupe(rows);
  } catch {
    // TransitClock down or slow: fall back rather than error.
    return [];
  }
}

function toRow(
  prediction: LivePrediction,
  etaSec: number,
  deps: AdapterDeps,
): ArrivalRow {
  const colors = deps.routeColors?.(prediction.routeId);

  return {
    routeId: prediction.routeId,
    routeShortName: prediction.routeShortName,
    routeColor: colors?.color ?? "",
    routeTextColor: colors?.textColor ?? "",
    directionId: prediction.directionId,
    headsign: prediction.headsign,
    provenance: "live",
    etaSec,
    ageSec: deps.ageForVehicle?.(prediction.vehicleId) ?? null,
    vehicleId: prediction.vehicleId,
  };
}

function dedupe(rows: ArrivalRow[]): ArrivalRow[] {
  const seen = new Set<string>();

  return rows.filter((row) => {
    const key = `${row.routeId}|${row.directionId}`;
    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

export type { ScheduledRow };
