import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "../shared/gtfs/csv";
import { mergeFeeds, type FeedTables } from "../shared/gtfs/normalise";
import { readZipEntries } from "../shared/gtfs/zip";
import {
  buildIndex,
  distanceMetres,
  isRailStop,
  listRoutes,
  nearestStops,
  routeDetail,
  searchFareStops,
  type GtfsIndex,
} from "./gtfs-index";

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

describe("route pattern derivation", () => {
  test("keeps a loop's repeated terminal stop with a 1-based sequence", () => {
    const patterns = index.patternsByRoute.get("U3030");

    expect(patterns).toHaveLength(1);
    const pattern = patterns![0];
    expect(pattern).toMatchObject({
      directionId: "0",
      headsign: "AJ76 HENTIAN TAMAN MULIA JAYA",
      loop: true,
    });
    expect(pattern.stops).toHaveLength(72);
    expect(pattern.stops[0]).toMatchObject({ id: "1000971", sequence: 1 });
    expect(pattern.stops[71]).toMatchObject({ id: "1000971", sequence: 72 });
    expect(pattern.stops.map((stop) => stop.sequence)).toEqual(
      Array.from({ length: 72 }, (_, position) => position + 1),
    );
  });

  test("gives a one-direction route a single non-loop pattern", () => {
    const patterns = index.patternsByRoute.get("T5810");

    expect(patterns).toHaveLength(1);
    const pattern = patterns![0];
    expect(pattern).toMatchObject({
      directionId: "0",
      headsign: "KL2012 PPR PINGGIRAN BUKIT JALIL",
      loop: false,
    });
    expect(pattern.stops).toHaveLength(21);
    expect(pattern.stops[0]).toMatchObject({ id: "1005059", sequence: 1 });
    expect(pattern.stops[20]).toMatchObject({ id: "1005057", sequence: 21 });
  });

  test("gives a bidirectional rail route two reverse patterns", () => {
    const patterns = index.patternsByRoute.get("AG");

    expect(patterns?.map((pattern) => pattern.directionId)).toEqual(["0", "1"]);
    const [outbound, inbound] = patterns!;
    expect(outbound).toMatchObject({
      headsign: "From Ampang to Sentul Timur",
      loop: false,
    });
    expect(inbound).toMatchObject({
      headsign: "From Sentul Timur to Ampang",
      loop: false,
    });
    expect(outbound.stops[0]).toMatchObject({ id: "AG18", sequence: 1 });
    expect(outbound.stops[17]).toMatchObject({ id: "AG1", sequence: 18 });
    expect(inbound.stops[0]).toMatchObject({ id: "AG1", sequence: 1 });
    expect(inbound.stops[17]).toMatchObject({ id: "AG18", sequence: 18 });
  });

  test("keeps variant stop sequences as extra patterns under one direction", () => {
    const patterns = index.patternsByRoute.get("P0040");

    expect(patterns).toHaveLength(2);
    expect(patterns?.every((pattern) => pattern.directionId === "0")).toBe(
      true,
    );
    expect(
      patterns?.map((pattern) => pattern.stops.length).sort((a, b) => a - b),
    ).toEqual([33, 37]);
    expect(patterns?.every((pattern) => pattern.loop)).toBe(true);
    expect(
      patterns?.every(
        (pattern) =>
          pattern.headsign === "PJ343 LRT TAMAN BAHAGIA" &&
          pattern.stops[0].id === "1001830" &&
          pattern.stops.at(-1)?.id === "1001830",
      ),
    ).toBe(true);
  });

  test("resolves full stop fields, including mrtfeeder codes and bus-kl descriptions", () => {
    const feeder = routeDetail(index, "30000130");
    const feederStop = feeder?.patterns[0]?.stops.find(
      (stop) => stop.id === "12000321",
    );

    expect(feederStop).toEqual({
      id: "12000321",
      name: "KOMPLEKS MUHIBBAH (BARAT)",
      code: "PJ785",
      desc: "",
      lat: 3.158009,
      lon: 101.5704,
      sequence: 23,
    });

    const brt = routeDetail(index, "B1000");
    expect(brt?.patterns[0]?.stops.at(-1)).toEqual({
      id: "1005840",
      name: "STESEN BRT SETIA JAYA",
      code: "",
      desc: "BRT LALUAN SUNWAY",
      lat: 3.082856,
      lon: 101.612238,
      sequence: 7,
    });
  });

  test("orders stop_times numerically by stop_sequence", () => {
    const synthetic = buildIndex({
      "stops.txt": [
        {
          stop_id: "S1",
          stop_code: "",
          stop_name: "First",
          stop_desc: "",
          stop_lat: "1",
          stop_lon: "1",
        },
        {
          stop_id: "S2",
          stop_code: "",
          stop_name: "Second",
          stop_desc: "",
          stop_lat: "2",
          stop_lon: "2",
        },
        {
          stop_id: "S3",
          stop_code: "",
          stop_name: "Third",
          stop_desc: "",
          stop_lat: "3",
          stop_lon: "3",
        },
      ],
      "routes.txt": [
        {
          route_id: "R1",
          agency_id: "agency",
          route_short_name: "1",
          route_long_name: "Route 1",
          route_color: "",
          route_text_color: "",
          category: "",
        },
      ],
      "trips.txt": [
        {
          route_id: "R1",
          trip_id: "T1",
          trip_headsign: "Third",
          direction_id: "0",
        },
      ],
      "stop_times.txt": [
        { trip_id: "T1", stop_id: "S1", stop_sequence: "10" },
        { trip_id: "T1", stop_id: "S2", stop_sequence: "2" },
        { trip_id: "T1", stop_id: "S3", stop_sequence: "1" },
      ],
    });

    const pattern = synthetic.patternsByRoute.get("R1")?.[0];
    expect(pattern?.stops.map((stop) => stop.id)).toEqual(["S3", "S2", "S1"]);
    expect(pattern?.stops.map((stop) => stop.sequence)).toEqual([1, 2, 3]);
  });

  test("uses the most frequent non-empty headsign for a pattern", () => {
    const stopTimes = ["T1", "T2", "T3", "T4"].flatMap((tripId) => [
      { trip_id: tripId, stop_id: "S1", stop_sequence: "1" },
      { trip_id: tripId, stop_id: "S2", stop_sequence: "2" },
    ]);
    const synthetic = buildIndex({
      "stops.txt": [
        {
          stop_id: "S1",
          stop_code: "",
          stop_name: "Origin",
          stop_desc: "",
          stop_lat: "1",
          stop_lon: "1",
        },
        {
          stop_id: "S2",
          stop_code: "",
          stop_name: "Terminal",
          stop_desc: "",
          stop_lat: "2",
          stop_lon: "2",
        },
      ],
      "routes.txt": [
        {
          route_id: "R1",
          agency_id: "agency",
          route_short_name: "1",
          route_long_name: "Route 1",
          route_color: "",
          route_text_color: "",
          category: "",
        },
      ],
      "trips.txt": [
        {
          route_id: "R1",
          trip_id: "T1",
          trip_headsign: "",
          direction_id: "0",
        },
        {
          route_id: "R1",
          trip_id: "T2",
          trip_headsign: "Rare",
          direction_id: "0",
        },
        {
          route_id: "R1",
          trip_id: "T3",
          trip_headsign: "Common",
          direction_id: "0",
        },
        {
          route_id: "R1",
          trip_id: "T4",
          trip_headsign: "Common",
          direction_id: "0",
        },
      ],
      "stop_times.txt": stopTimes,
    });

    expect(synthetic.patternsByRoute.get("R1")).toHaveLength(1);
    expect(synthetic.patternsByRoute.get("R1")?.[0]?.headsign).toBe("Common");
  });

  test("falls back to the last stop name when trips have no headsign", () => {
    const synthetic = buildIndex({
      "stops.txt": [
        {
          stop_id: "S1",
          stop_code: "",
          stop_name: "Origin",
          stop_desc: "",
          stop_lat: "1",
          stop_lon: "1",
        },
        {
          stop_id: "S2",
          stop_code: "",
          stop_name: "Destination",
          stop_desc: "",
          stop_lat: "2",
          stop_lon: "2",
        },
      ],
      "routes.txt": [
        {
          route_id: "R1",
          agency_id: "agency",
          route_short_name: "1",
          route_long_name: "Route 1",
          route_color: "",
          route_text_color: "",
          category: "",
        },
      ],
      "trips.txt": [
        {
          route_id: "R1",
          trip_id: "T1",
          trip_headsign: "",
          direction_id: "0",
        },
      ],
      "stop_times.txt": [
        { trip_id: "T1", stop_id: "S1", stop_sequence: "1" },
        { trip_id: "T1", stop_id: "S2", stop_sequence: "2" },
      ],
    });

    expect(synthetic.patternsByRoute.get("R1")?.[0]?.headsign).toBe(
      "Destination",
    );
  });
});

describe("route listing and detail", () => {
  test("lists all 238 routes in routesForStop order", () => {
    const routes = listRoutes(index);

    expect(routes).toHaveLength(238);
    expect(new Set(routes.map((route) => route.id)).size).toBe(238);
    expect(routes.slice(0, 8).map((route) => route.id)).toEqual([
      "AG",
      "BRT",
      "KGL",
      "KJ",
      "MR",
      "PYL",
      "SA",
      "PH",
    ]);
    expect(
      routes
        .filter((route) => route.mode === "bus")
        .slice(49, 51)
        .map((route) => route.shortName),
    ).toEqual(["AJ2B", "AJ03"]);
    expect(routes.slice(0, 20).map((route) => route.id)).toEqual([
      "AG",
      "BRT",
      "KGL",
      "KJ",
      "MR",
      "PYL",
      "SA",
      "PH",
      "U1510",
      "U1708",
      "U1710",
      "U1730",
      "U1800",
      "U1900",
      "U2000",
      "U2018",
      "U2020",
      "U2200",
      "U2220",
      "U2500",
    ]);
    expect(routes.slice(-5).map((route) => route.id)).toEqual([
      "30000027",
      "30000030",
      "T8500",
      "T8510",
      "30000068",
    ]);
  });

  test("gives every route at least one non-empty pattern", () => {
    const routes = listRoutes(index);

    expect(
      routes.every((route) => {
        const patterns = routeDetail(index, route.id)?.patterns ?? [];

        return (
          route.directionCount >= 1 &&
          route.stopCount >= 1 &&
          patterns.length > 0 &&
          patterns.every((pattern) => pattern.stops.length > 0)
        );
      }),
    ).toBe(true);
  });

  test("drops trips without stop_times without creating an empty pattern", () => {
    const detail = routeDetail(index, "T4069");

    expect(detail?.patterns).toHaveLength(1);
    expect(detail?.patterns[0]?.stops).toHaveLength(87);
    expect(detail?.patterns[0]?.stops.every((stop) => stop.id.length > 0)).toBe(
      true,
    );
  });

  test("carries route agency and count metadata on each list item", () => {
    const routes = listRoutes(index);

    expect(routes.find((route) => route.id === "AG")).toEqual({
      id: "AG",
      shortName: "AGL",
      longName: "Ampang Line",
      color: "e57200",
      textColor: "FFFFFF",
      mode: "lrt",
      agencyId: "rapidrail",
      directionCount: 2,
      stopCount: 18,
    });
    expect(routes.find((route) => route.id === "P0040")).toMatchObject({
      agencyId: "rapidkl",
      directionCount: 1,
      stopCount: 37,
    });
  });

  test("filters routes by short name, long name and id case-insensitively", () => {
    expect(listRoutes(index, { q: "pj04" }).map((route) => route.id)).toEqual([
      "P0040",
    ]);
    expect(
      listRoutes(index, { q: "AMPANG LINE" }).map((route) => route.id),
    ).toEqual(["AG"]);
    expect(listRoutes(index, { q: "u3030" }).map((route) => route.id)).toEqual([
      "U3030",
    ]);
  });

  test("filters routes by mode and excludes other modes", () => {
    expect(listRoutes(index, { mode: "lrt" }).map((route) => route.id)).toEqual(
      ["AG", "KJ", "SA", "PH"],
    );
    expect(listRoutes(index, { mode: "mrt" }).map((route) => route.id)).toEqual(
      ["KGL", "PYL"],
    );
    expect(listRoutes(index, { mode: "mrl" }).map((route) => route.id)).toEqual(
      ["MR"],
    );
    expect(listRoutes(index, { mode: "brt" }).map((route) => route.id)).toEqual(
      ["BRT"],
    );
    const bus = listRoutes(index, { mode: "bus" });
    expect(bus).toHaveLength(230);
    expect(bus.every((route) => route.mode === "bus")).toBe(true);
  });

  test("combines q and mode with AND", () => {
    expect(
      listRoutes(index, { q: "ampang", mode: "lrt" }).map((route) => route.id),
    ).toEqual(["AG"]);
    expect(
      listRoutes(index, { q: "ampang", mode: "bus" }).some(
        (route) => route.id === "AG",
      ),
    ).toBe(false);
  });

  test("returns route metadata with patterns, or undefined for unknown ids", () => {
    expect(routeDetail(index, "AG")?.route).toMatchObject({
      id: "AG",
      agencyId: "rapidrail",
      directionCount: 2,
      stopCount: 18,
    });
    expect(routeDetail(index, "AG")?.patterns).toHaveLength(2);
    expect(routeDetail(index, "does-not-exist")).toBeUndefined();
  });
});

describe("fare-supported stops", () => {
  test("treats rail stops as fare-supported and bus stops as not", () => {
    expect(isRailStop(index, "BRT1")).toBe(true);
    expect(isRailStop(index, "KG16")).toBe(true);
    expect(isRailStop(index, "AG1")).toBe(true);
    expect(isRailStop(index, "1005840")).toBe(false);
    expect(isRailStop(index, "1005834")).toBe(false);
    expect(isRailStop(index, "does-not-exist")).toBe(false);
  });

  test("filters before slicing so bus matches cannot crowd out rail stops", () => {
    expect(
      searchFareStops(index, "setia jaya", 1).map((stop) => stop.id),
    ).toEqual(["BRT1"]);
  });

  test("excludes the bus BRT duplicates from fare-stop search", () => {
    expect(searchFareStops(index, "1005840", 10)).toEqual([]);
    expect(
      searchFareStops(index, "setia jaya", 10).map((stop) => stop.id),
    ).not.toContain("1005840");
  });

  test("matches fare stops by id and name case-insensitively", () => {
    expect(searchFareStops(index, "kg16", 10).map((stop) => stop.id)).toEqual([
      "KG16",
    ]);
    expect(
      searchFareStops(index, "pasar seni", 10).map((stop) => stop.id),
    ).toContain("KG16");
  });

  test("returns all 187 fare-supported stops for an empty query", () => {
    const stops = searchFareStops(index, "", 1000);

    expect(stops).toHaveLength(187);
    expect(stops.every((stop) => isRailStop(index, stop.id))).toBe(true);
  });
});

describe("nearestStops", () => {
  test("filters rail stops before applying limit", () => {
    const [nearest] = nearestStops(index, 3.082856, 101.612238, 1, "rail");

    expect(nearest?.id).not.toBe("1005840");
    expect(isRailStop(index, nearest!.id)).toBe(true);
  });

  test("filters bus stops before applying limit", () => {
    const stops = nearestStops(index, 3.082856, 101.612238, 50, "bus");

    expect(stops).toHaveLength(50);
    expect(stops.every((stop) => !isRailStop(index, stop.id))).toBe(true);
  });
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
    expect(distanceMetres(3.082856, 101.612238, 3.082856, 101.612238)).toBe(0);
    expect(
      distanceMetres(3.082856, 101.612238, 3.092856, 101.612238),
    ).toBeCloseTo(1111.95, 0);
  });
});
