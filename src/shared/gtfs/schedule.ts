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
  serviceStart?: string;
  serviceEnd?: string;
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
  const tripStartSec = new Map<
    string,
    { sequence: number; arrivalSec: number }
  >();
  for (const row of tables["stop_times.txt"] ?? []) {
    if (!row.arrival_time) continue;

    const arrivalSec = parseGtfsTime(row.arrival_time);
    const entries = stopTimes.get(row.stop_id) ?? [];
    entries.push({
      tripId: row.trip_id,
      arrivalSec,
    });
    stopTimes.set(row.stop_id, entries);

    const sequence = Number(row.stop_sequence);
    const current = tripStartSec.get(row.trip_id);
    if (!current || sequence < current.sequence) {
      tripStartSec.set(row.trip_id, { sequence, arrivalSec });
    }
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
      const spans = new Map<string, { start: number; end: number }>();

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
          const tripStart =
            tripStartSec.get(stopTime.tripId)?.arrivalSec ?? stopTime.arrivalSec;
          const offsetSec = stopTime.arrivalSec - tripStart;
          const spanKey = `${trip.routeId}|${trip.directionId}`;
          for (const window of windows) {
            const start = window.startSec + offsetSec;
            const end = window.endSec + offsetSec;
            const span = spans.get(spanKey);
            spans.set(
              spanKey,
              span
                ? {
                    start: Math.min(span.start, start),
                    end: Math.max(span.end, end),
                  }
                : { start, end },
            );
          }

          const window = windows.find(
            (candidate) =>
              nowSec >= candidate.startSec + offsetSec &&
              nowSec <= candidate.endSec + offsetSec,
          );
          if (!window) continue;

          candidates.push({
            eta: Number.POSITIVE_INFINITY,
            row: {
              ...base,
              provenance: "scheduled_headway",
              etaSec: null,
              headwaySec: window.headwaySecs,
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
        const span = spans.get(key);
        rows.push(
          candidate.row.provenance === "scheduled_headway" && span
            ? {
                ...candidate.row,
                serviceStart: formatServiceTime(span.start),
                serviceEnd: formatServiceTime(span.end),
              }
            : candidate.row,
        );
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

function formatServiceTime(seconds: number): string {
  const dayOffset = Math.floor(seconds / 86400);
  const inDay = seconds % 86400;
  const hours = Math.floor(inDay / 3600);
  const minutes = Math.floor((inDay % 3600) / 60);
  const clock = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;

  return dayOffset > 0 ? `${clock} (+${dayOffset})` : clock;
}
