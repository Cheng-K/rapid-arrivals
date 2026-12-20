import type { GtfsRow } from "./csv.ts";

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface ServiceDay {
  /** YYYYMMDD in Kuala Lumpur, matching GTFS calendar dates. */
  date: string;
  day: Weekday;
  activeServiceIds: string[];
  status: "active" | "no-service";
}

const TIME_ZONE = "Asia/Kuala_Lumpur";

/**
 * A service day is a Kuala Lumpur calendar day. The container clock is UTC, so
 * "today" must never come from the host timezone.
 */
export function resolveServiceDay(
  calendars: GtfsRow[],
  calendarDates: GtfsRow[],
  at: Date,
): ServiceDay {
  const { date, day } = kualaLumpurDay(at);
  const active = new Set<string>();

  for (const row of calendars) {
    if (row[day] === "1" && date >= row.start_date && date <= row.end_date) {
      active.add(row.service_id);
    }
  }

  // calendar_dates overrides calendar.txt: 1 adds a service, 2 removes it.
  for (const row of calendarDates) {
    if (row.date !== date) continue;

    if (row.exception_type === "1") active.add(row.service_id);
    if (row.exception_type === "2") active.delete(row.service_id);
  }

  return {
    date,
    day,
    activeServiceIds: [...active],
    status: active.size > 0 ? "active" : "no-service",
  };
}

function kualaLumpurDay(at: Date): { date: string; day: Weekday } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const part = (type: string) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";

  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
  })
    .format(at)
    .toLowerCase() as Weekday;

  return {
    date: `${part("year")}${part("month")}${part("day")}`,
    day,
  };
}
