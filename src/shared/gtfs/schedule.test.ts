import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "./csv";
import { mergeFeeds } from "./normalise";
import type { Tables } from "./normalise";
import { buildSchedule } from "./schedule";
import { readZipEntries } from "./zip";

const fixture = (zip: string) => {
  const entries = readZipEntries(
    readFileSync(
      join(import.meta.dirname, "../../../test/fixtures/static", zip),
    ),
  );

  return Object.fromEntries(
    Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
  );
};

const synthetic: Tables = {
  "calendar.txt": [
    {
      service_id: "W",
      monday: "1",
      tuesday: "1",
      wednesday: "1",
      thursday: "1",
      friday: "1",
      saturday: "0",
      sunday: "0",
      start_date: "20260101",
      end_date: "20261231",
    },
    {
      service_id: "E",
      monday: "0",
      tuesday: "0",
      wednesday: "0",
      thursday: "0",
      friday: "0",
      saturday: "1",
      sunday: "1",
      start_date: "20260101",
      end_date: "20261231",
    },
  ],
  "calendar_dates.txt": [],
  "stops.txt": [{ stop_id: "s1", stop_name: "One" }],
  "routes.txt": [
    {
      route_id: "R1",
      route_short_name: "1",
      route_color: "112233",
      route_text_color: "FFFFFF",
    },
    { route_id: "R2", route_short_name: "2" },
  ],
  "trips.txt": [
    {
      route_id: "R1",
      service_id: "W",
      trip_id: "headwayTrip",
      direction_id: "0",
      trip_headsign: "Headway",
    },
    {
      route_id: "R1",
      service_id: "W",
      trip_id: "scheduledTrip",
      direction_id: "1",
      trip_headsign: "Scheduled",
    },
    {
      route_id: "R2",
      service_id: "E",
      trip_id: "weekendTrip",
      direction_id: "0",
      trip_headsign: "Weekend",
    },
  ],
  "stop_times.txt": [
    {
      trip_id: "headwayTrip",
      stop_id: "s1",
      arrival_time: "08:00:00",
      stop_sequence: "1",
    },
    {
      trip_id: "scheduledTrip",
      stop_id: "s1",
      arrival_time: "08:30:00",
      stop_sequence: "1",
    },
    {
      trip_id: "weekendTrip",
      stop_id: "s1",
      arrival_time: "09:00:00",
      stop_sequence: "1",
    },
  ],
  "frequencies.txt": [
    {
      trip_id: "headwayTrip",
      start_time: "06:00:00",
      end_time: "10:00:00",
      headway_secs: "1800",
      exact_times: "0",
    },
  ],
};

// Wednesday 07:00 in Kuala Lumpur.
const wednesdayMorning = new Date("2026-12-08T23:00:00Z");

describe("buildSchedule", () => {
  const schedule = buildSchedule(synthetic);

  test("returns a headway window, never a fabricated minute", () => {
    const rows = schedule.arrivalsAt("s1", wednesdayMorning);
    const headway = rows.find((row) => row.provenance === "scheduled_headway");

    expect(headway).toMatchObject({
      routeShortName: "1",
      etaSec: null,
      headwaySec: 1800,
      windowStart: "06:00",
      windowEnd: "10:00",
    });
  });

  test("keeps the scheduled trip for the same stop", () => {
    const rows = schedule.arrivalsAt("s1", wednesdayMorning);
    const scheduled = rows.find((row) => row.provenance === "scheduled");

    expect(scheduled).toMatchObject({ etaSec: 5400, headsign: "Scheduled" });
  });

  test("omits a headway trip outside its frequency window", () => {
    const afternoon = new Date("2026-12-09T04:00:00Z"); // Wed 12:00 MYT
    const rows = schedule.arrivalsAt("s1", afternoon);

    expect(rows.map((row) => row.provenance)).toEqual([]);
  });

  test("only uses services active on that day", () => {
    const saturdayMorning = new Date("2026-12-12T00:00:00Z"); // Sat 08:00 MYT
    const rows = schedule.arrivalsAt("s1", saturdayMorning);

    expect(rows.map((row) => row.headsign)).toEqual(["Weekend"]);
  });
});

describe("buildSchedule against the real merged archive", () => {
  let schedule: ReturnType<typeof buildSchedule>;
  const saturdayNoon = new Date("2026-12-12T04:00:00Z");

  beforeAll(() => {
    schedule = buildSchedule(
      mergeFeeds([
        {
          name: "kl",
          agencyId: "rapidkl",
          tables: fixture("rapid-bus-kl.zip"),
        },
        {
          name: "mrt",
          agencyId: "rapidkl-mrtfeeder",
          tables: fixture("rapid-bus-mrtfeeder.zip"),
        },
        {
          name: "rail",
          agencyId: "rapidrail",
          tables: fixture("rapid-rail-kl.zip"),
        },
      ]),
    );
  });

  test("the BRT stop reports its headway, not a countdown", () => {
    const rows = schedule.arrivalsAt("1005840", saturdayNoon);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provenance: "scheduled_headway",
      routeShortName: "SUNWAY LINE",
      headwaySec: 360,
      windowStart: "06:00",
      windowEnd: "24:00",
      etaSec: null,
    });
  });

  test("the mrtfeeder stop reports real scheduled departures", () => {
    const rows = schedule.arrivalsAt("12000321", saturdayNoon);

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.provenance === "scheduled")).toBe(true);
    expect(rows.every((row) => typeof row.etaSec === "number")).toBe(true);
    expect(rows.map((row) => row.etaSec)).toEqual(
      [...rows.map((row) => row.etaSec)].sort((a, b) => (a ?? 0) - (b ?? 0)),
    );
  });

  test("a rail stop reports its headway window, never a countdown", () => {
    const rows = schedule.arrivalsAt("MR1", saturdayNoon);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      routeId: "MR",
      routeShortName: "MRL",
      provenance: "scheduled_headway",
      etaSec: null,
      headwaySec: 720,
      windowStart: "06:00",
      windowEnd: "23:30",
    });
  });
});
