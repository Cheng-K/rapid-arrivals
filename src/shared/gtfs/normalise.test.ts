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

beforeAll(() => {
  kl = load("rapid-bus-kl.zip", "rapidkl");
  mrt = load("rapid-bus-mrtfeeder.zip", "rapidkl-mrtfeeder");
});

describe("normaliseFeed", () => {
  test("synthesises agency_id for the feed that has no agency_id column", () => {
    expect(normaliseFeed(mrt)["agency.txt"][0]).toMatchObject({
      agency_id: "rapidkl-mrtfeeder",
      agency_name: "MRT Feeder Bus",
    });
    expect(normaliseFeed(kl)["agency.txt"][0]?.agency_id).toBe("rapidkl");
  });

  test("fills the empty agency_id on mrtfeeder routes", () => {
    const route = normaliseFeed(mrt)["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );

    expect(route?.agency_id).toBe("rapidkl-mrtfeeder");
  });

  test("resolves a display route name when route_short_name is empty", () => {
    const mrtRoute = normaliseFeed(mrt)["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );
    const klRoute = normaliseFeed(kl)["routes.txt"].find(
      (row) => row.route_id === "B1000",
    );

    expect(mrtRoute?.route_short_name).toBe("T117");
    expect(klRoute?.route_short_name).toBe("SUNWAY LINE");
  });

  test("emits route colours empty for mrtfeeder and keeps them for kl", () => {
    const mrtRoute = normaliseFeed(mrt)["routes.txt"].find(
      (row) => row.route_id === "30000143",
    );
    const klRoute = normaliseFeed(kl)["routes.txt"].find(
      (row) => row.route_id === "B1000",
    );

    expect(mrtRoute?.route_color).toBe("");
    expect(klRoute?.route_color).toBe("21618C");
  });

  test("emits stop_code and stop_desc for both feeds, empty where absent", () => {
    const klStop = normaliseFeed(kl)["stops.txt"].find(
      (row) => row.stop_id === "1005840",
    );
    const mrtStop = normaliseFeed(mrt)["stops.txt"].find(
      (row) => row.stop_id === "12000321",
    );

    expect(klStop).toMatchObject({
      stop_code: "",
      stop_desc: "BRT LALUAN SUNWAY",
    });
    expect(mrtStop).toMatchObject({ stop_code: "PJ785", stop_desc: "" });
  });

  test("computes cumulative shape distance in kilometres for kl", () => {
    const shape = normaliseFeed(kl)["shapes.txt"].filter(
      (row) => row.shape_id === "U222002",
    );

    expect(shape[0]?.shape_dist_traveled).toBe("0.000000");
    expect(shape[1]?.shape_dist_traveled).toBe("0.043000");
  });

  test("preserves mrtfeeder's own shape distances verbatim", () => {
    const shape = normaliseFeed(mrt)["shapes.txt"].filter(
      (row) => row.shape_id === "1000000061",
    );

    expect(shape[0]?.shape_dist_traveled).toBe("0.0");
    expect(shape[1]?.shape_dist_traveled).toBe("0.08646499");
  });

  test("derives a headsign from the last stop only when upstream has none", () => {
    const trips = normaliseFeed(kl)["trips.txt"];
    const klTrip = trips.find(
      (row) => row.trip_id === "weekday_S1040_S104002_0",
    );
    const mrtTrip = normaliseFeed(mrt)["trips.txt"].find(
      (row) => row.trip_id === "261030010049S10",
    );

    expect(klTrip?.trip_headsign).toBe("AJ52 HUB SRI NILAM");
    expect(mrtTrip?.trip_headsign).toBe("MRT SURIAN - SEK 11 KOTA DAMANSARA");
  });

  test("carries calendar_dates only where upstream ships them", () => {
    expect(normaliseFeed(kl)["calendar_dates.txt"]).toHaveLength(0);
    expect(normaliseFeed(mrt)["calendar_dates.txt"]).toHaveLength(4);
  });

  test("carries frequencies only where upstream ships them", () => {
    expect(normaliseFeed(kl)["frequencies.txt"]).toHaveLength(2116);
    expect(normaliseFeed(mrt)["frequencies.txt"]).toHaveLength(0);
  });

  test("emits columns in GTFS reference order regardless of input order", () => {
    const route = normaliseFeed(mrt)["routes.txt"][0];

    expect(Object.keys(route)).toEqual([
      "route_id",
      "agency_id",
      "route_short_name",
      "route_long_name",
      "route_type",
      "route_color",
      "route_text_color",
    ]);
  });
});

describe("mergeFeeds", () => {
  test("merges the two real archives", () => {
    const merged = mergeFeeds([kl, mrt]);

    expect(merged["agency.txt"]).toHaveLength(2);
    expect(merged["stops.txt"]).toHaveLength(4111 + 2119);
    expect(merged["trips.txt"]).toHaveLength(2119 + 6291);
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
