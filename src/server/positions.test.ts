import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "../shared/gtfs/csv";
import { mergeFeeds, type FeedTables } from "../shared/gtfs/normalise";
import { readZipEntries } from "../shared/gtfs/zip";
import { buildIndex, type GtfsIndex, type Stop } from "./gtfs-index";
import { NEARBY_RADIUS_M, vehiclesForStop } from "./positions";
import type { VehiclePosition } from "./poller";

const FIXTURES = join(
  import.meta.dirname,
  "..",
  "..",
  "test",
  "fixtures",
  "static",
);

function load(zip: string, agencyId: string): FeedTables {
  const entries = readZipEntries(readFileSync(join(FIXTURES, zip)));
  const tables = Object.fromEntries(
    Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
  );

  return { name: zip, agencyId, tables };
}

let index: GtfsIndex;
let stop: Stop;
let mrtStop: Stop;

beforeAll(() => {
  const merged = mergeFeeds([
    load("rapid-bus-kl.zip", "rapidkl"),
    load("rapid-bus-mrtfeeder.zip", "rapidkl-mrtfeeder"),
    load("rapid-rail-kl.zip", "rapidrail"),
  ]);

  index = buildIndex(merged, "2026-12-12T04:00:00.000Z");
  stop = index.stopById.get("1005840") as Stop;
  mrtStop = index.stopById.get("12001792") as Stop;
});

const position = (
  overrides: Partial<VehiclePosition> = {},
): VehiclePosition => ({
  feed: "rapid-bus-kl",
  vehicleId: "V1",
  tripId: "weekday_B1000_B100002_0",
  routeId: "B1000",
  lat: stop.lat,
  lon: stop.lon,
  bearing: 90,
  speed: 5,
  timestamp: 1_800_000_000,
  ...overrides,
});

describe("vehiclesForStop", () => {
  test("maps a nearby vehicle on a route serving the stop to the response shape", () => {
    const result = vehiclesForStop(index, stop, [position()]);

    expect(result).toEqual([
      {
        vehicleId: "V1",
        routeId: "B1000",
        routeShortName: "SUNWAY LINE",
        routeColor: "21618C",
        routeTextColor: "FFFFFF",
        lat: stop.lat,
        lon: stop.lon,
        bearing: 90,
        reportedAt: new Date(1_800_000_000 * 1000).toISOString(),
      },
    ]);
  });

  test("resolves mrtfeeder vehicles through tripId instead of their short-name routeId", () => {
    const result = vehiclesForStop(index, mrtStop, [
      position({
        feed: "rapid-bus-mrtfeeder",
        vehicleId: "VAJ3415",
        tripId: "261030030200S8",
        routeId: "T453",
        lat: mrtStop.lat,
        lon: mrtStop.lon,
        bearing: null,
      }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      vehicleId: "VAJ3415",
      routeId: "30000094",
      routeShortName: "T453",
      routeColor: "",
      routeTextColor: "",
      bearing: null,
    });
  });

  test("drops an mrtfeeder trip that has no static trip entry", () => {
    const result = vehiclesForStop(index, mrtStop, [
      position({
        feed: "rapid-bus-mrtfeeder",
        vehicleId: "VH4925",
        tripId: "261030031693S2",
        routeId: "T803",
        lat: mrtStop.lat,
        lon: mrtStop.lon,
      }),
    ]);

    expect(result).toEqual([]);
  });

  test("falls back to the report routeId when there is no tripId", () => {
    const result = vehiclesForStop(index, stop, [
      position({ tripId: null, routeId: "B1000" }),
    ]);

    expect(result.map((vehicle) => vehicle.routeId)).toEqual(["B1000"]);
  });

  test("excludes vehicles whose route does not serve the stop", () => {
    const result = vehiclesForStop(index, stop, [
      position({
        vehicleId: "OTHER",
        tripId: "weekday_S1040_S104002_0",
        routeId: "S1040",
      }),
    ]);

    expect(result).toEqual([]);
  });

  test("keeps vehicles within 2000 m and sorts them by distance", () => {
    const far = position({
      vehicleId: "FAR",
      lat: stop.lat + 0.01,
    });
    const near = position({ vehicleId: "NEAR" });
    const tooFar = position({
      vehicleId: "TOO_FAR",
      lat: stop.lat + 0.03,
    });

    const result = vehiclesForStop(index, stop, [far, tooFar, near]);

    expect(NEARBY_RADIUS_M).toBe(2000);
    expect(result.map((vehicle) => vehicle.vehicleId)).toEqual([
      "NEAR",
      "FAR",
    ]);
  });

  test("skips vehicles whose route cannot be resolved to a route summary", () => {
    const result = vehiclesForStop(index, stop, [
      position({ vehicleId: "NO_ROUTE", tripId: null, routeId: "NOPE" }),
      position({
        vehicleId: "NO_TRIP",
        tripId: "missing-trip",
        routeId: "B1000",
      }),
      position({ vehicleId: "NEITHER", tripId: null, routeId: null }),
    ]);

    expect(result).toEqual([]);
  });

  test("skips vehicles with missing coordinates", () => {
    const result = vehiclesForStop(index, stop, [
      position({ vehicleId: "NO_LAT", lat: null }),
      position({ vehicleId: "NO_LON", lon: null }),
    ]);

    expect(result).toEqual([]);
  });

  test("skips a vehicle with no timestamp", () => {
    const result = vehiclesForStop(index, stop, [
      position({ timestamp: null }),
    ]);

    expect(result).toEqual([]);
  });
});
