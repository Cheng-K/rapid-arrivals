import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "../shared/gtfs/csv";
import { mergeFeeds, type FeedTables } from "../shared/gtfs/normalise";
import { readZipEntries } from "../shared/gtfs/zip";
import { buildIndex, distanceMetres, type GtfsIndex } from "./gtfs-index";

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

beforeAll(() => {
  const merged = mergeFeeds([
    load("rapid-bus-kl.zip", "rapidkl"),
    load("rapid-bus-mrtfeeder.zip", "rapidkl-mrtfeeder"),
    load("rapid-rail-kl.zip", "rapidrail"),
  ]);

  index = buildIndex(merged, "2026-12-12T04:00:00.000Z");
});

describe("buildIndex", () => {
  test("keeps the trip to static route mapping, including mrtfeeder", () => {
    expect(index.routeIdByTrip.get("261030030200S8")).toBe("30000094");
    expect(index.routeById.get("30000094")?.shortName).toBe("T453");
    expect(index.routeIdByTrip.get("weekday_B1000_B100002_0")).toBe("B1000");
  });
});

describe("distanceMetres", () => {
  test("computes great-circle metres between two points", () => {
    expect(
      distanceMetres(3.082856, 101.612238, 3.082856, 101.612238),
    ).toBe(0);
    expect(
      distanceMetres(3.082856, 101.612238, 3.092856, 101.612238),
    ).toBeCloseTo(1111.95, 0);
  });
});
