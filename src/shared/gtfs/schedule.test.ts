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
  "stops.txt": [
    { stop_id: "s1", stop_name: "One" },
    { stop_id: "s2", stop_name: "Two" },
  ],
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
      trip_id: "headwayEvening",
      direction_id: "0",
      trip_headsign: "Headway evening",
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
    {
      route_id: "R2",
      service_id: "W",
      trip_id: "nightTrip",
      direction_id: "1",
      trip_headsign: "Night",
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
      trip_id: "headwayTrip",
      stop_id: "s2",
      arrival_time: "08:30:00",
      stop_sequence: "2",
    },
    {
      trip_id: "headwayEvening",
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
    {
      trip_id: "nightTrip",
      stop_id: "s1",
      arrival_time: "08:00:00",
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
    {
      trip_id: "headwayTrip",
      start_time: "10:00:00",
      end_time: "11:30:00",
      headway_secs: "3600",
      exact_times: "0",
    },
    {
      trip_id: "headwayEvening",
      start_time: "12:00:00",
      end_time: "14:00:00",
      headway_secs: "1200",
      exact_times: "0",
    },
    {
      trip_id: "nightTrip",
      start_time: "22:00:00",
      end_time: "25:00:00",
      headway_secs: "1800",
      exact_times: "0",
    },
  ],
};

// Wednesday 07:00 in Kuala Lumpur.
const wednesdayMorning = new Date("2026-12-08T23:00:00Z");

describe("buildSchedule", () => {
  const schedule = buildSchedule(synthetic);

  test("returns the full service span with the active band's headway", () => {
    const rows = schedule.arrivalsAt("s1", wednesdayMorning);
    const headway = rows.find((row) => row.provenance === "scheduled_headway");

    expect(headway).toMatchObject({
      routeShortName: "1",
      etaSec: null,
      headwaySec: 1800,
      serviceStart: "06:00",
      serviceEnd: "14:00",
    });
  });

  test("keeps the scheduled trip for the same stop", () => {
    const rows = schedule.arrivalsAt("s1", wednesdayMorning);
    const scheduled = rows.find((row) => row.provenance === "scheduled");

    expect(scheduled).toMatchObject({ etaSec: 5400, headsign: "Scheduled" });
  });

  test("omits a headway trip outside its frequency window", () => {
    const afternoon = new Date("2026-12-09T07:00:00Z"); // Wed 15:00 MYT
    const rows = schedule.arrivalsAt("s1", afternoon);

    expect(rows.map((row) => row.provenance)).toEqual([]);
  });

  test("uses the headway of the band active at the stop", () => {
    const lateMorning = new Date("2026-12-09T02:45:00Z"); // Wed 10:45 MYT
    const rows = schedule.arrivalsAt("s1", lateMorning);
    const headway = rows.find((row) => row.provenance === "scheduled_headway");

    expect(headway).toMatchObject({
      headwaySec: 3600,
      serviceStart: "06:00",
      serviceEnd: "14:00",
    });
  });

  test("marks a service window that runs past midnight", () => {
    const night = new Date("2026-12-09T14:30:00Z"); // Wed 22:30 MYT
    const rows = schedule.arrivalsAt("s1", night);
    const headway = rows.find((row) => row.provenance === "scheduled_headway");

    expect(headway).toMatchObject({
      routeId: "R2",
      headwaySec: 1800,
      serviceStart: "22:00",
      serviceEnd: "01:00 (+1)",
    });
  });

  test("shifts frequency windows by the stop's run-time offset", () => {
    const beforeFirstTrain = new Date("2026-12-08T22:15:00Z"); // Wed 06:15 MYT
    const early = schedule.arrivalsAt("s2", beforeFirstTrain);
    expect(
      early.find((row) => row.provenance === "scheduled_headway"),
    ).toBeUndefined();

    const lateMorning = new Date("2026-12-09T02:45:00Z"); // Wed 10:45 MYT
    const rows = schedule.arrivalsAt("s2", lateMorning);
    const headway = rows.find((row) => row.provenance === "scheduled_headway");

    expect(headway).toMatchObject({
      headwaySec: 3600,
      serviceStart: "06:30",
      serviceEnd: "12:00",
    });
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

  test("the BRT stop reports its station span, not a countdown", () => {
    const rows = schedule.arrivalsAt("1005840", saturdayNoon);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provenance: "scheduled_headway",
      routeShortName: "SUNWAY LINE",
      headwaySec: 360,
      serviceStart: "06:30",
      serviceEnd: "00:30 (+1)",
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

  test("a rail stop reports its active band and station span, never a countdown", () => {
    const rows = schedule.arrivalsAt("MR1", saturdayNoon);
    const spans = rows
      .filter((row) => row.routeId === "MR")
      .map((row) => ({
        directionId: row.directionId,
        routeShortName: row.routeShortName,
        provenance: row.provenance,
        etaSec: row.etaSec,
        headwaySec: row.headwaySec,
        serviceStart: row.serviceStart,
        serviceEnd: row.serviceEnd,
      }));

    expect(spans).toEqual([
      {
        directionId: "0",
        routeShortName: "MRL",
        provenance: "scheduled_headway",
        etaSec: null,
        headwaySec: 720,
        serviceStart: "06:00",
        serviceEnd: "23:30",
      },
      {
        directionId: "1",
        routeShortName: "MRL",
        provenance: "scheduled_headway",
        etaSec: null,
        headwaySec: 720,
        serviceStart: "06:26",
        serviceEnd: "23:56",
      },
    ]);
  });

  test("a rail station's span follows its run-time offset on the line", () => {
    const fridayNoon = new Date("2026-12-11T04:00:00Z"); // Fri 12:00 MYT
    const rows = schedule.arrivalsAt("KG16", fridayNoon);
    const klu = rows.filter((row) => row.routeId === "KGL");

    expect(klu).toHaveLength(2);
    expect(klu.find((row) => row.directionId === "0")).toMatchObject({
      headwaySec: 600,
      serviceStart: "06:35",
      serviceEnd: "00:35 (+1)",
    });
    expect(klu.find((row) => row.directionId === "1")).toMatchObject({
      headwaySec: 600,
      serviceStart: "06:51",
      serviceEnd: "00:51 (+1)",
    });
  });
});
