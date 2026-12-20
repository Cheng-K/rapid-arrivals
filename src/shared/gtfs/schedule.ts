import type { Tables } from "./normalise.ts";
import { resolveServiceDay } from "./service-day.ts";
import { parseGtfsTime } from "./time.ts";

export interface ScheduledRow {
  routeId: string;
  routeShortName: string;
  routeColor: string;
  routeTextColor: string;
  directionId: string;
  headsign: string;
  provenance: "scheduled" | "scheduled_headway";
  /** null for headway rows: there is no honest minute to show. */
  etaSec: number | null;
  headwaySec?: number;
  windowStart?: string;
  windowEnd?: string;
}

export interface Schedule {
  arrivalsAt(stopId: string, at: Date, limit?: number): ScheduledRow[];
}

interface FrequencyWindow {
  startSec: number;
  endSec: number;
  headwaySecs: number;
}

const DEFAULT_LIMIT = 6;
const TIME_ZONE = "Asia/Kuala_Lumpur";

export function buildSchedule(tables: Tables): Schedule {
  const routes = new Map(
    (tables["routes.txt"] ?? []).map((row) => [
      row.route_id,
      {
        shortName: row.route_short_name,
        color: row.route_color,
        textColor: row.route_text_color,
      },
    ]),
  );

  const trips = new Map(
    (tables["trips.txt"] ?? []).map((row) => [
      row.trip_id,
      {
        routeId: row.route_id,
        serviceId: row.service_id,
        directionId: row.direction_id,
        headsign: row.trip_headsign,
      },
    ]),
  );

  const frequencies = new Map<string, FrequencyWindow[]>();
  for (const row of tables["frequencies.txt"] ?? []) {
    const windows = frequencies.get(row.trip_id) ?? [];
    windows.push({
      startSec: parseGtfsTime(row.start_time),
      endSec: parseGtfsTime(row.end_time),
      headwaySecs: Number(row.headway_secs),
    });
    frequencies.set(row.trip_id, windows);
  }

  const stopTimes = new Map<string, { tripId: string; arrivalSec: number }[]>();
  for (const row of tables["stop_times.txt"] ?? []) {
    if (!row.arrival_time) continue;

    const entries = stopTimes.get(row.stop_id) ?? [];
    entries.push({
      tripId: row.trip_id,
      arrivalSec: parseGtfsTime(row.arrival_time),
    });
    stopTimes.set(row.stop_id, entries);
  }

  const calendars = tables["calendar.txt"] ?? [];
  const calendarDates = tables["calendar_dates.txt"] ?? [];

  return {
    arrivalsAt(stopId, at, limit = DEFAULT_LIMIT) {
      const { activeServiceIds } = resolveServiceDay(
        calendars,
        calendarDates,
        at,
      );
      const active = new Set(activeServiceIds);
      const nowSec = secondsSinceMidnight(at);
      const candidates: { eta: number; row: ScheduledRow }[] = [];

      for (const stopTime of stopTimes.get(stopId) ?? []) {
        const trip = trips.get(stopTime.tripId);
        if (!trip || !active.has(trip.serviceId)) continue;

        const route = routes.get(trip.routeId);
        const base = {
          routeId: trip.routeId,
          // mrtfeeder's resolved short name comes from route_long_name.
          routeShortName: route?.shortName || trip.routeId,
          routeColor: route?.color ?? "",
          routeTextColor: route?.textColor ?? "",
          directionId: trip.directionId,
          headsign: trip.headsign,
        };
        const windows = frequencies.get(stopTime.tripId);

        if (windows?.length) {
          const window = windows.find(
            (candidate) =>
              nowSec >= candidate.startSec && nowSec <= candidate.endSec,
          );
          if (!window) continue;

          candidates.push({
            eta: Number.POSITIVE_INFINITY,
            row: {
              ...base,
              provenance: "scheduled_headway",
              etaSec: null,
              headwaySec: window.headwaySecs,
              windowStart: formatHhmm(window.startSec),
              windowEnd: formatHhmm(window.endSec),
            },
          });
        } else if (stopTime.arrivalSec >= nowSec) {
          candidates.push({
            eta: stopTime.arrivalSec - nowSec,
            row: {
              ...base,
              provenance: "scheduled",
              etaSec: stopTime.arrivalSec - nowSec,
            },
          });
        }
      }

      candidates.sort((left, right) => left.eta - right.eta);

      // One row per route and direction, soonest first.
      const seen = new Set<string>();
      const rows: ScheduledRow[] = [];
      for (const candidate of candidates) {
        const key = `${candidate.row.routeId}|${candidate.row.directionId}`;
        if (seen.has(key)) continue;

        seen.add(key);
        rows.push(candidate.row);
        if (rows.length >= limit) break;
      }

      return rows;
    },
  };
}

function secondsSinceMidnight(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: string) =>
    Number(parts.find((candidate) => candidate.type === type)?.value ?? 0);

  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

function formatHhmm(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
