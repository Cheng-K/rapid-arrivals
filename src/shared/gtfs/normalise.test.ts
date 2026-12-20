import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "./csv";
import { mergeFeeds, normaliseFeed, type FeedTables } from "./normalise";
import { readZipEntries } from "./zip";

const fixture = (name: string) =>
  readFileSync(
    join(import.meta.dirname, "../../../test/fixtures/static", name),
  );

function load(name: string, agencyId: string): FeedTables {
  const entries = readZipEntries(fixture(name));
  const tables = Object.fromEntries(
    Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
  );

  return { name, agencyId, tables };
}

let kl: FeedTables;
let mrt: FeedTables;
let rail: FeedTables;
let klTables: ReturnType<typeof normaliseFeed>;
let mrtTables: ReturnType<typeof normaliseFeed>;
let railTables: ReturnType<typeof normaliseFeed>;

beforeAll(() => {
  kl = load("rapid-bus-kl.zip", "rapidkl");
  mrt = load("rapid-bus-mrtfeeder.zip", "rapidkl-mrtfeeder");
  rail = load("rapid-rail-kl.zip", "rapidrail");
  klTables = normaliseFeed(kl);
  mrtTables = normaliseFeed(mrt);
  railTables = normaliseFeed(rail);
});

describe("normaliseFeed", () => {
  test("synthesises agency_id for the feed that has no agency_id column", () => {
    expect(mrtTables["agency.txt"][0]).toMatchObject({
      agency_id: "rapidkl-mrtfeeder",
      agency_name: "MRT Feeder Bus",
    });
    expect(klTables["agency.txt"][0]?.agency_id).toBe("rapidkl");
  });

  test("fills the empty agency_id on mrtfeeder routes", () => {
    const route = mrtTables["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );

    expect(route?.agency_id).toBe("rapidkl-mrtfeeder");
  });

  test("resolves a display route name when route_short_name is empty", () => {
    const mrtRoute = mrtTables["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );
    const klRoute = klTables["routes.txt"].find(
      (row) => row.route_id === "B1000",
    );

    expect(mrtRoute?.route_short_name).toBe("T117");
    expect(klRoute?.route_short_name).toBe("SUNWAY LINE");
  });

  test("emits route colours empty for mrtfeeder and keeps them for kl", () => {
    const mrtRoute = mrtTables["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );
    const klRoute = klTables["routes.txt"].find(
      (row) => row.route_id === "B1000",
    );

    expect(mrtRoute?.route_color).toBe("");
    expect(klRoute?.route_color).toBe("21618C");
  });

  test("emits stop_code and stop_desc for both feeds, empty where absent", () => {
    const klStop = klTables["stops.txt"].find(
      (row) => row.stop_id === "1005840",
    );
    const mrtStop = mrtTables["stops.txt"].find(
      (row) => row.stop_id === "12000321",
    );

    expect(klStop).toMatchObject({
      stop_code: "",
      stop_desc: "BRT LALUAN SUNWAY",
    });
    expect(mrtStop).toMatchObject({ stop_code: "PJ785", stop_desc: "" });
  });

  test("computes cumulative shape distance in kilometres for kl", () => {
    const shape = klTables["shapes.txt"].filter(
      (row) => row.shape_id === "U222002",
    );

    expect(shape[0]?.shape_dist_traveled).toBe("0.000000");
    expect(shape[1]?.shape_dist_traveled).toBe("0.043000");
  });

  test("preserves mrtfeeder's own shape distances verbatim", () => {
    const shape = mrtTables["shapes.txt"].filter(
      (row) => row.shape_id === "1000000061",
    );

    expect(shape[0]?.shape_dist_traveled).toBe("0.0");
    expect(shape[1]?.shape_dist_traveled).toBe("0.08646499");
  });

  test("derives a headsign from the last stop only when upstream has none", () => {
    const klTrip = klTables["trips.txt"].find(
      (row) => row.trip_id === "weekday_S1040_S104002_0",
    );
    const mrtTrip = mrtTables["trips.txt"].find(
      (row) => row.trip_id === "261030010049S10",
    );

    expect(klTrip?.trip_headsign).toBe("AJ52 HUB SRI NILAM");
    expect(mrtTrip?.trip_headsign).toBe("MRT SURIAN - SEK 11 KOTA DAMANSARA");
  });

  test("carries calendar_dates only where upstream ships them", () => {
    expect(klTables["calendar_dates.txt"]).toHaveLength(0);
    expect(mrtTables["calendar_dates.txt"]).toHaveLength(4);
  });

  test("carries frequencies only where upstream ships them", () => {
    expect(klTables["frequencies.txt"]).toHaveLength(2116);
    expect(mrtTables["frequencies.txt"]).toHaveLength(0);
  });

  test("emits columns in GTFS reference order regardless of input order", () => {
    const route = mrtTables["routes.txt"][0];

    expect(Object.keys(route)).toEqual([
      "route_id",
      "agency_id",
      "route_short_name",
      "route_long_name",
      "route_type",
      "route_color",
      "route_text_color",
      "category",
    ]);
  });

  test("keeps the rail category so LRT and MRT stay distinct", () => {
    const railRoute = (id: string) =>
      railTables["routes.txt"].find((row) => row.route_id === id);

    expect(railRoute("KJ")?.category).toBe("LRT");
    expect(railRoute("KGL")?.category).toBe("MRT");
    expect(railRoute("MR")?.category).toBe("MRL");
    expect(railRoute("BRT")?.category).toBe("BRT");
    expect(klTables["routes.txt"][0]?.category).toBe("");
  });

  test("keeps the rail feed's agency, route names and colours", () => {
    const route = railTables["routes.txt"].find((row) => row.route_id === "KJ");

    expect(railTables["agency.txt"][0]).toMatchObject({
      agency_id: "rapidrail",
      agency_name: "rapidrail",
    });
    expect(route).toMatchObject({
      agency_id: "rapidrail",
      route_short_name: "KJL",
      route_color: "D50032",
      route_text_color: "FFFFFF",
    });
  });

  test("emits empty stop_code and stop_desc for rail stops", () => {
    const stop = railTables["stops.txt"].find((row) => row.stop_id === "KJ15");

    expect(stop).toMatchObject({
      stop_name: "KL SENTRAL - REDONE",
      stop_code: "",
      stop_desc: "",
    });
  });

  test("carries the rail feed's frequency windows", () => {
    expect(railTables["frequencies.txt"]).toHaveLength(106);
    expect(railTables["frequencies.txt"][0]).toMatchObject({
      trip_id: "AGL_MonFri_0",
      start_time: "6:00:00",
      end_time: "9:00:00",
      headway_secs: "180",
    });
  });
});

describe("stop_times shape distance", () => {
  test("computes it along the shape for a feed that omits it", () => {
    const feed: FeedTables = {
      name: "synthetic",
      agencyId: "synthetic",
      tables: {
        "stops.txt": [
          {
            stop_id: "s1",
            stop_name: "Start",
            stop_lat: "3.0",
            stop_lon: "101.0000",
          },
          {
            stop_id: "s2",
            stop_name: "Three quarters",
            stop_lat: "3.0",
            stop_lon: "101.0015",
          },
        ],
        "trips.txt": [
          {
            route_id: "R",
            service_id: "daily",
            trip_id: "t1",
            trip_headsign: "End",
            direction_id: "0",
            shape_id: "sh1",
          },
        ],
        "stop_times.txt": [
          {
            trip_id: "t1",
            arrival_time: "06:00:00",
            departure_time: "06:00:00",
            stop_id: "s1",
            stop_sequence: "1",
            stop_headsign: "",
          },
          {
            trip_id: "t1",
            arrival_time: "06:05:00",
            departure_time: "06:05:00",
            stop_id: "s2",
            stop_sequence: "2",
            stop_headsign: "",
          },
        ],
        "shapes.txt": [
          {
            shape_id: "sh1",
            shape_pt_lat: "3.0",
            shape_pt_lon: "101.0000",
            shape_pt_sequence: "1",
          },
          {
            shape_id: "sh1",
            shape_pt_lat: "3.0",
            shape_pt_lon: "101.0020",
            shape_pt_sequence: "2",
          },
        ],
      },
    };

    const rows = normaliseFeed(feed)["stop_times.txt"];

    expect(rows[0]?.shape_dist_traveled).toBe("0.000000");
    expect(rows[1]?.shape_dist_traveled).toBe("0.166564");
  });

  test("preserves mrtfeeder's own stop_times distances", () => {
    const row = mrtTables["stop_times.txt"].find(
      (entry) =>
        entry.trip_id === "261030030001S10" && entry.stop_sequence === "1",
    );

    expect(row?.shape_dist_traveled).toBe("0.11169799999999999");
  });

  test("projects a real kl trip monotonically", () => {
    const rows = klTables["stop_times.txt"]
      .filter((entry) => entry.trip_id === "weekday_S1040_S104002_0")
      .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    const km = rows.map((row) => Number(row.shape_dist_traveled));

    expect(km.length).toBeGreaterThan(10);
    expect(rows.every((row) => row.shape_dist_traveled !== "")).toBe(true);
    expect(km.every(Number.isFinite)).toBe(true);
    expect(km.at(-1)).toBeGreaterThan(1);
    for (let index = 1; index < km.length; index += 1) {
      expect(km[index]).toBeGreaterThanOrEqual(km[index - 1]);
    }
  });
});

describe("mergeFeeds", () => {
  test("merges the three real archives", () => {
    const merged = mergeFeeds([kl, mrt, rail]);

    expect(merged["agency.txt"]).toHaveLength(3);
    expect(merged["stops.txt"]).toHaveLength(4111 + 2119 + 187);
    expect(merged["routes.txt"]).toHaveLength(139 + 91 + 8);
    expect(merged["trips.txt"]).toHaveLength(2119 + 6291 + 48);
  });

  test("fails loudly if the two feeds ever share an id", () => {
    const headersOnly: FeedTables = {
      name: "feed-b",
      agencyId: "b",
      tables: {
        "routes.txt": [
          {
            route_id: "S1040",
            agency_id: "b",
            route_short_name: "X",
            route_long_name: "X",
            route_type: "3",
          },
        ],
      },
    };

    expect(() => mergeFeeds([kl, headersOnly])).toThrow(/route_id "S1040"/);
  });
});
