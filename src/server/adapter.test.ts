import { describe, expect, test } from "vitest";
import type { Schedule, ScheduledRow } from "../shared/gtfs/schedule";
import {
  arrivalsForStop,
  type LivePrediction,
  type TransitClockSource,
} from "./adapter";

const NOW = "2026-12-13T04:00:00Z";
const nowSec = Math.floor(Date.parse(NOW) / 1000);
const now = () => new Date(NOW);

const scheduled = (overrides: Partial<ScheduledRow> = {}): ScheduledRow => ({
  routeId: "R1",
  routeShortName: "1",
  routeColor: "",
  routeTextColor: "",
  directionId: "0",
  headsign: "Scheduled",
  provenance: "scheduled",
  etaSec: 600,
  ...overrides,
});

const scheduleOf = (rows: ScheduledRow[]): Schedule => ({
  arrivalsAt: () => rows,
});

const sourceOf = (rows: LivePrediction[]): TransitClockSource => ({
  predictions: async () => rows,
});

const live = (overrides: Partial<LivePrediction> = {}): LivePrediction => ({
  routeId: "R1",
  routeShortName: "1",
  directionId: "0",
  headsign: "Live",
  time: nowSec + 300,
  vehicleId: "V1",
  ...overrides,
});

describe("arrivalsForStop", () => {
  test("turns TransitClock predictions into live rows with age", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([]),
        transitclock: sourceOf([live()]),
        now,
        ageForVehicle: () => 42,
      },
      "s1",
    );

    expect(rows).toEqual([
      {
        routeId: "R1",
        routeShortName: "1",
        routeColor: "",
        routeTextColor: "",
        directionId: "0",
        headsign: "Live",
        provenance: "live",
        etaSec: 300,
        ageSec: 42,
        vehicleId: "V1",
      },
    ]);
  });

  test("carries route colours onto live rows when known", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([]),
        transitclock: sourceOf([live()]),
        now,
        routeColors: (routeId) =>
          routeId === "R1"
            ? { color: "21618C", textColor: "FFFFFF" }
            : undefined,
      },
      "s1",
    );

    expect(rows[0]).toMatchObject({
      routeColor: "21618C",
      routeTextColor: "FFFFFF",
    });
  });

  test("falls back to scheduled rows when TransitClock fails", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([scheduled()]),
        transitclock: {
          predictions: async () => {
            throw new Error("connection refused");
          },
        },
        now,
      },
      "s1",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provenance: "scheduled",
      etaSec: 600,
      ageSec: null,
    });
  });

  test("prefers the live row for the same route and direction", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([
          scheduled({ routeId: "R1", etaSec: 600 }),
          scheduled({ routeId: "R2", routeShortName: "2", etaSec: 900 }),
        ]),
        transitclock: sourceOf([live({ routeId: "R1" })]),
        now,
      },
      "s1",
    );

    expect(rows.map((row) => [row.routeId, row.provenance])).toEqual([
      ["R1", "live"],
      ["R2", "scheduled"],
    ]);
  });

  test("never shows a negative countdown", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([scheduled()]),
        transitclock: sourceOf([live({ time: nowSec - 30 })]),
        now,
      },
      "s1",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.provenance).toBe("scheduled");
  });

  test("every row carries a provenance", async () => {
    const rows = await arrivalsForStop(
      {
        schedule: scheduleOf([
          scheduled(),
          scheduled({
            routeId: "H1",
            directionId: "1",
            provenance: "scheduled_headway",
            etaSec: null,
            headwaySec: 1800,
          }),
        ]),
        transitclock: sourceOf([live({ routeId: "L1" })]),
        now,
      },
      "s1",
    );

    expect(rows.every((row) => row.provenance)).toBe(true);
  });
});
