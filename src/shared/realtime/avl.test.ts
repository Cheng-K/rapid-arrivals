import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { decodeFeed, encodeFeeds, type VehicleReport } from "./avl";
import { KLANG_VALLEY, sanitiseReports } from "./sanitise";

const FIXTURES = join(import.meta.dirname, "../../../test/fixtures/realtime");

const decode = (feed: string) =>
  decodeFeed(feed, readFileSync(join(FIXTURES, `${feed}.midday.pb`)));

const kl = decode("rapid-bus-kl");
const mrt = decode("rapid-bus-mrtfeeder");

describe("decodeFeed", () => {
  test("reads both real captures with their trip and route ids", () => {
    expect(kl.headerTimestamp).toBeGreaterThan(1_700_000_000);
    expect(kl.reports.length).toBeGreaterThan(0);
    expect(mrt.reports.length).toBeGreaterThan(0);

    const report = kl.reports[0];
    expect(report.tripId).toMatch(/^weekend_/);
    expect(report.routeId).toBeTruthy();
    expect(report.vehicleId).toBeTruthy();
  });
});

describe("sanitiseReports", () => {
  test("keeps valid reports and dedupes the ones sharing a trip_id", () => {
    const { reports, dropped } = sanitiseReports(
      kl.reports,
      kl.headerTimestamp ?? 0,
    );

    expect(reports).toHaveLength(kl.reports.length - dropped.duplicateTrip);
    expect(dropped.duplicateTrip).toBeGreaterThan(0);
    expect({
      stale: dropped.stale,
      future: dropped.future,
      malformed: dropped.malformed,
      offMap: dropped.offMap,
    }).toEqual({ stale: 0, future: 0, malformed: 0, offMap: 0 });
  });

  test("catches the bad clock and off-map position in the mrtfeeder capture", () => {
    const { dropped } = sanitiseReports(mrt.reports, mrt.headerTimestamp ?? 0);

    expect(dropped.future).toBeGreaterThan(0);
    expect(dropped.offMap).toBeGreaterThan(0);
  });

  test("drops a report older than five minutes", () => {
    const now = 1_800_000_000;
    const { reports, dropped } = sanitiseReports(
      [{ ...kl.reports[0], timestamp: now - 301 }],
      now,
    );

    expect(reports).toHaveLength(0);
    expect(dropped.stale).toBe(1);
  });

  test("drops a report timestamped more than two minutes ahead", () => {
    const now = 1_800_000_000;
    const { reports, dropped } = sanitiseReports(
      [{ ...kl.reports[0], timestamp: now + 121 }],
      now,
    );

    expect(reports).toHaveLength(0);
    expect(dropped.future).toBe(1);
  });

  test("drops Null Island and coordinates outside the Klang Valley", () => {
    const now = 1_800_000_000;
    const atNullIsland: VehicleReport = {
      ...kl.reports[0],
      lat: 0,
      lon: 0,
      timestamp: now,
    };
    const offMap: VehicleReport = {
      ...kl.reports[0],
      lat: 5,
      lon: 101,
      timestamp: now,
    };

    const { reports, dropped } = sanitiseReports([atNullIsland, offMap], now);

    expect(reports).toHaveLength(0);
    expect(dropped.offMap).toBe(2);
    expect(KLANG_VALLEY.minLat).toBe(2.5);
  });

  test("drops a report with no timestamp or position instead of crashing", () => {
    const { reports, dropped } = sanitiseReports(
      [{ ...kl.reports[0], timestamp: null }],
      1_800_000_000,
    );

    expect(reports).toHaveLength(0);
    expect(dropped.malformed).toBe(1);
  });

  test("treats bearing at rest as unknown rather than due north", () => {
    const now = 1_800_000_000;
    const stopped: VehicleReport = {
      ...kl.reports[0],
      speed: 0,
      bearing: 0,
      timestamp: now,
    };

    const { reports } = sanitiseReports([stopped], now);

    expect(reports[0]?.bearing).toBeNull();
    expect(reports[0]?.speed).toBe(0);
  });

  test("keeps only the newest report when two vehicles claim one trip", () => {
    const now = 1_800_000_000;
    const older: VehicleReport = {
      ...kl.reports[0],
      vehicleId: "OLD",
      timestamp: now - 40,
    };
    const newer: VehicleReport = {
      ...kl.reports[0],
      vehicleId: "NEW",
      timestamp: now - 5,
    };

    const { reports, dropped } = sanitiseReports([older, newer], now);

    expect(reports).toHaveLength(1);
    expect(reports[0]?.vehicleId).toBe("NEW");
    expect(dropped.duplicateTrip).toBe(1);
  });

  test("returns every valid vehicle before trip dedupe for the map path", () => {
    const now = 1_800_000_000;
    const first: VehicleReport = {
      ...kl.reports[0],
      vehicleId: "A",
      timestamp: now,
    };
    const second: VehicleReport = {
      ...kl.reports[0],
      vehicleId: "B",
      timestamp: now,
    };
    const stale: VehicleReport = {
      ...kl.reports[0],
      vehicleId: "C",
      timestamp: now - 301,
    };

    const { reports, accepted } = sanitiseReports([first, second, stale], now);

    expect(reports).toHaveLength(1);
    expect(accepted.map((report) => report.vehicleId)).toEqual(["A", "B"]);
  });
});

describe("encodeFeeds", () => {
  test("merges both feeds into one message whose entity ids stay unique", () => {
    const merged = encodeFeeds([
      { feed: "rapid-bus-kl", reports: kl.reports },
      { feed: "rapid-bus-mrtfeeder", reports: mrt.reports },
    ]);

    const decoded = decodeFeed("merged", merged);
    const ids = decoded.reports.map((report) => report.entityId);

    expect(decoded.reports).toHaveLength(
      kl.reports.length + mrt.reports.length,
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^rapid-bus-(kl|mrtfeeder):/.test(id))).toBe(true);
  });

  test("stamps the header with the newest input and keeps start_time", () => {
    const older = { ...kl, headerTimestamp: 1_800_000_000 };
    const newer = { ...mrt, headerTimestamp: 1_800_000_100 };

    const decoded = decodeFeed("merged", encodeFeeds([older, newer]));

    expect(decoded.headerTimestamp).toBe(1_800_000_100);
    expect(decoded.reports[0]?.startTime).toBe(kl.reports[0]?.startTime);
    expect(decoded.reports[0]?.startDate).toBe(kl.reports[0]?.startDate);
  });
});
