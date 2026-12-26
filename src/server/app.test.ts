import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { parseTable } from "../shared/gtfs/csv";
import { mergeFeeds, type FeedTables } from "../shared/gtfs/normalise";
import { readZipEntries } from "../shared/gtfs/zip";
import { createApp } from "./app";
import { createRateLimiter } from "./rate-limit";
import { buildIndex, type GtfsIndex } from "./gtfs-index";
import {
  FareServiceError,
  type FareBreakdown,
  type FareService,
} from "./fares";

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
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  const merged = mergeFeeds([
    load("rapid-bus-kl.zip", "rapidkl"),
    load("rapid-bus-mrtfeeder.zip", "rapidkl-mrtfeeder"),
    load("rapid-rail-kl.zip", "rapidrail"),
  ]);

  index = buildIndex(merged, "2026-12-12T04:00:00.000Z");
  app = createApp(index);
});

const get = (path: string) => app.request(path);

interface StopRouteSummary {
  id: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: string;
  mode: string;
}

interface StopSummary {
  id: string;
  name: string;
  code: string;
  distanceM?: number;
  routes?: StopRouteSummary[];
}

interface RouteListItemBody {
  id: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: string;
  mode: string;
  agencyId: string;
  directionCount: number;
  stopCount: number;
}

interface RouteStopBody {
  id: string;
  name: string;
  code: string;
  desc: string;
  lat: number;
  lon: number;
  sequence: number;
}

interface RoutePatternBody {
  directionId: string;
  headsign: string;
  loop: boolean;
  stops: RouteStopBody[];
}

async function json<T>(path: string): Promise<T> {
  return (await get(path)).json() as Promise<T>;
}

describe("GET /api/health", () => {
  test("reports ok", async () => {
    const response = await get("/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("GET /api/meta", () => {
  test("reports import time, row counts and attribution", async () => {
    const body = await (await get("/api/meta")).json();

    expect(body).toMatchObject({
      importedAt: "2026-12-12T04:00:00.000Z",
      counts: { stops: 6417, routes: 238, trips: 8458 },
      attribution: "Data by data.gov.my, CC BY 4.0",
    });
  });
});

describe("GET /api/stops", () => {
  test("search finds a stop by name", async () => {
    const body = await json<{ stops: StopSummary[] }>(
      "/api/stops?q=setia%20jaya",
    );

    expect(body.stops[0]).toMatchObject({
      id: "1005840",
      name: "STESEN BRT SETIA JAYA",
    });
  });

  test("search finds an mrtfeeder stop by its stop_code", async () => {
    const body = await json<{ stops: StopSummary[] }>("/api/stops?q=PJ785");

    expect(body.stops[0]).toMatchObject({ id: "12000321", code: "PJ785" });
  });

  test("search returns the stop's lines sorted with bus codes before letters", async () => {
    const body = await json<{ stops: StopSummary[] }>("/api/stops?q=AJ52");

    expect(body.stops[0]?.routes?.map((route) => route.shortName)).toEqual([
      "300",
      "AJ2A",
      "AJ2B",
    ]);
  });

  test("search returns rail lines with their mode and human name", async () => {
    const body = await json<{ stops: StopSummary[] }>("/api/stops?q=MIHARJA");
    const stop = body.stops.find((candidate) => candidate.id === "AG12");

    expect(stop?.routes).toEqual([
      {
        id: "AG",
        shortName: "AGL",
        longName: "Ampang Line",
        color: "e57200",
        textColor: "FFFFFF",
        mode: "lrt",
      },
    ]);
  });

  test("rejects a request with neither q nor coordinates", async () => {
    expect((await get("/api/stops")).status).toBe(400);
  });

  test("nearest returns the stop itself at zero distance", async () => {
    const body = await json<{ stops: StopSummary[] }>(
      "/api/stops?lat=3.082856&lon=101.612238&limit=3",
    );

    expect(body.stops).toHaveLength(3);
    expect(body.stops[0]).toMatchObject({ id: "1005840" });
    expect(body.stops[0].distanceM).toBeLessThan(5);
    expect(body.stops[0].routes?.map((route) => route.shortName)).toEqual([
      "SUNWAY LINE",
    ]);
  });

  test("nearest rail finds a rail stop even when the closest stops are bus", async () => {
    const body = await json<{ stops: StopSummary[] }>(
      "/api/stops?lat=3.082856&lon=101.612238&limit=1&kind=rail",
    );

    expect(body.stops).toHaveLength(1);
    expect(body.stops[0]?.routes?.every((route) => route.mode !== "bus")).toBe(
      true,
    );
  });

  test("nearest bus never returns a rail stop", async () => {
    const body = await json<{ stops: StopSummary[] }>(
      "/api/stops?lat=3.082856&lon=101.612238&limit=50&kind=bus",
    );

    expect(body.stops.length).toBeGreaterThan(0);
    expect(
      body.stops.every((stop) =>
        stop.routes?.every((route) => route.mode === "bus"),
      ),
    ).toBe(true);
  });

  test("rejects an unknown kind with lat and lon", async () => {
    const response = await get(
      "/api/stops?lat=3.082856&lon=101.612238&kind=tram",
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "unknown kind" });
  });

  test("rejects kind without coordinates", async () => {
    for (const path of [
      "/api/stops?kind=rail",
      "/api/stops?q=setia%20jaya&kind=rail",
    ]) {
      const response = await get(path);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "kind requires lat and lon",
      });
    }
  });
});

describe("GET /api/stops/:id", () => {
  test("returns the stop with the routes that serve it", async () => {
    const body = await json<{
      stop: { id: string; name: string };
      routes: {
        id: string;
        shortName: string;
        color: string;
        textColor: string;
      }[];
    }>("/api/stops/1005840");

    expect(body.stop).toMatchObject({
      id: "1005840",
      name: "STESEN BRT SETIA JAYA",
    });
    expect(body.routes).toEqual([
      {
        id: "B1000",
        shortName: "SUNWAY LINE",
        longName: "BRT USJ 7 - BRT Setia Jaya",
        color: "21618C",
        textColor: "FFFFFF",
        mode: "bus",
      },
    ]);
  });

  test("404s for an unknown stop", async () => {
    expect((await get("/api/stops/does-not-exist")).status).toBe(404);
  });
});

describe("GET /api/fares validation", () => {
  test("400s when either stop is missing or empty", async () => {
    for (const path of [
      "/api/fares",
      "/api/fares?from=KG16",
      "/api/fares?to=KG16",
      "/api/fares?from=KG16&to=",
      "/api/fares?from=&to=BRT1",
    ]) {
      const response = await get(path);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "from and to are required",
      });
    }
  });

  test("400s for an unknown stop or a bus stop", async () => {
    for (const path of [
      "/api/fares?from=nope&to=KG16",
      "/api/fares?from=KG16&to=nope",
      "/api/fares?from=1005840&to=KG16",
      "/api/fares?from=KG16&to=1005834",
    ]) {
      const response = await get(path);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "unsupported stop" });
    }
  });

  test("400s when both stops are the same", async () => {
    const response = await get("/api/fares?from=KG16&to=KG16");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "from and to must be different",
    });
  });

  test("503s for a valid request when no fare service is configured", async () => {
    const response = await get("/api/fares?from=KG16&to=BRT1");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "fare service unavailable",
    });
  });
});

describe("GET /api/fares/stops validation", () => {
  test("400s when q is missing or empty", async () => {
    for (const path of ["/api/fares/stops", "/api/fares/stops?q="]) {
      const response = await get(path);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "provide q" });
    }
  });
});

describe("GET /api/fares", () => {
  const breakdown: FareBreakdown = {
    adult: "4.00",
    cash: "4.00",
    cashless: "3.50",
    concession: "1.90",
    fare: "4.00",
  };
  const appWithFares = (fares: FareService) =>
    createApp(index, undefined, { fares });

  test("returns fares from the injected service", async () => {
    const fares = vi.fn<FareService["fares"]>(async () => breakdown);

    const response = await appWithFares({ fares }).request(
      "/api/fares?from=KG16&to=BRT1",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ fares: breakdown });
    expect(fares).toHaveBeenCalledWith("KG16", "BRT1");
  });

  test("502s when the fare service fails", async () => {
    const fares = vi.fn<FareService["fares"]>(async () => {
      throw new FareServiceError("fare service -> HTTP 502");
    });

    const response = await appWithFares({ fares }).request(
      "/api/fares?from=KG16&to=BRT1",
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "fare service unavailable",
    });
  });
});

describe("GET /api/fares/stops", () => {
  test("returns only fare-supported stops with their routes", async () => {
    const response = await get("/api/fares/stops?q=setia%20jaya");
    const body = (await response.json()) as { stops: StopSummary[] };

    expect(response.status).toBe(200);
    expect(body.stops.map((stop) => stop.id)).toEqual(["BRT1"]);
    expect(body.stops[0]?.routes).toEqual([
      {
        id: "BRT",
        shortName: "BRT",
        longName: "Sunway Line",
        color: "115740",
        textColor: "FFFFFF",
        mode: "brt",
      },
    ]);
  });

  test("finds fare-supported stops by id", async () => {
    const response = await get("/api/fares/stops?q=kg16");
    const body = (await response.json()) as { stops: StopSummary[] };

    expect(body.stops.map((stop) => stop.id)).toEqual(["KG16"]);
    expect(body.stops[0]?.routes?.map((route) => route.mode)).toEqual(["mrt"]);
  });
});

describe("GET /api/routes", () => {
  test("lists all 238 routes with mode, agency and counts", async () => {
    const response = await get("/api/routes");
    const body = (await response.json()) as { routes: RouteListItemBody[] };

    expect(response.status).toBe(200);
    expect(body.routes).toHaveLength(238);
    expect(body.routes.find((route) => route.id === "AG")).toEqual({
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
    expect(body.routes.find((route) => route.id === "P0040")).toMatchObject({
      agencyId: "rapidkl",
      directionCount: 1,
      stopCount: 37,
    });
  });

  test("filters by q across short name, long name and id", async () => {
    const byShortName = await json<{ routes: { id: string }[] }>(
      "/api/routes?q=pj04",
    );
    const byLongName = await json<{ routes: { id: string }[] }>(
      "/api/routes?q=ampang%20line",
    );
    const byId = await json<{ routes: { id: string }[] }>(
      "/api/routes?q=U3030",
    );

    expect(byShortName.routes.map((route) => route.id)).toEqual(["P0040"]);
    expect(byLongName.routes.map((route) => route.id)).toEqual(["AG"]);
    expect(byId.routes.map((route) => route.id)).toEqual(["U3030"]);
  });

  test("filters each mode and excludes other modes", async () => {
    const expected: [string, number][] = [
      ["bus", 230],
      ["lrt", 4],
      ["mrt", 2],
      ["mrl", 1],
      ["brt", 1],
    ];

    for (const [mode, count] of expected) {
      const body = await json<{ routes: RouteListItemBody[] }>(
        `/api/routes?mode=${mode}`,
      );

      expect(body.routes).toHaveLength(count);
      expect(body.routes.every((route) => route.mode === mode)).toBe(true);
    }
  });

  test("accepts an upper-case mode", async () => {
    const body = await json<{ routes: RouteListItemBody[] }>(
      "/api/routes?mode=LRT",
    );

    expect(body.routes.map((route) => route.id)).toEqual([
      "AG",
      "KJ",
      "SA",
      "PH",
    ]);
  });

  test("combines q and mode with AND", async () => {
    const lrt = await json<{ routes: { id: string }[] }>(
      "/api/routes?mode=lrt&q=ampang",
    );
    const bus = await json<{ routes: { id: string }[] }>(
      "/api/routes?mode=bus&q=ampang",
    );

    expect(lrt.routes.map((route) => route.id)).toEqual(["AG"]);
    expect(bus.routes.length).toBeGreaterThan(0);
    expect(bus.routes.some((route) => route.id === "AG")).toBe(false);
  });

  test("rejects an unknown mode", async () => {
    const response = await get("/api/routes?mode=tram");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "unknown mode" });
  });
});

describe("GET /api/routes/:id", () => {
  test("returns the route and ordered patterns with full stop fields", async () => {
    const response = await get("/api/routes/AG");
    const body = (await response.json()) as {
      route: RouteListItemBody;
      patterns: RoutePatternBody[];
    };

    expect(response.status).toBe(200);
    expect(body.route).toMatchObject({
      id: "AG",
      shortName: "AGL",
      longName: "Ampang Line",
      mode: "lrt",
      agencyId: "rapidrail",
      directionCount: 2,
      stopCount: 18,
    });
    expect(body.patterns).toHaveLength(2);
    expect(body.patterns.map((pattern) => pattern.directionId)).toEqual([
      "0",
      "1",
    ]);
    expect(body.patterns[0]).toMatchObject({
      directionId: "0",
      headsign: "From Ampang to Sentul Timur",
      loop: false,
    });
    expect(body.patterns[0].stops).toHaveLength(18);
    expect(body.patterns[0].stops[0]).toEqual({
      id: "AG18",
      name: "AMPANG",
      code: "",
      desc: "",
      lat: 3.150318,
      lon: 101.760049,
      sequence: 1,
    });
    expect(body.patterns[0].stops[17]).toMatchObject({
      id: "AG1",
      name: "SENTUL TIMUR",
      sequence: 18,
    });
    expect(body.patterns[1].stops[0]).toMatchObject({ id: "AG1", sequence: 1 });
    expect(body.patterns[1].stops[17]).toMatchObject({
      id: "AG18",
      sequence: 18,
    });
  });

  test("keeps variant patterns under one direction", async () => {
    const body = await json<{
      route: RouteListItemBody;
      patterns: RoutePatternBody[];
    }>("/api/routes/P0040");

    expect(body.route.directionCount).toBe(1);
    expect(body.route.stopCount).toBe(37);
    expect(body.patterns).toHaveLength(2);
    expect(body.patterns.every((pattern) => pattern.directionId === "0")).toBe(
      true,
    );
    expect(body.patterns.map((pattern) => pattern.stops.length)).toEqual([
      33, 37,
    ]);
  });

  test("404s for an unknown route", async () => {
    const response = await get("/api/routes/does-not-exist");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "route not found" });
  });
});

describe("realtime routes", () => {
  const realtimeApp = () =>
    createApp(index, {
      avl: () => new Uint8Array([1, 2, 3]),
      feeds: () => [{ name: "rapid-bus-kl", stale: false }],
      recordActivity: vi.fn(),
    });

  test("serves /avl as protobuf from the poller", async () => {
    const response = await realtimeApp().request("/avl");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-protobuf");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  test("exposes per-feed diagnostics", async () => {
    const response = await realtimeApp().request("/api/feeds");
    const body = (await response.json()) as {
      feeds: { name: string; stale: boolean }[];
    };

    expect(body.feeds).toEqual([{ name: "rapid-bus-kl", stale: false }]);
  });

  test("exposes transitclock health when a handler is wired", async () => {
    const transitclock = {
      configured: true,
      lastSuccessAt: 1790000000,
      lastFailureAt: 1789999900,
      lastError: "transitclock predictions -> HTTP 500",
      consecutiveFailures: 2,
      circuitOpenUntil: null,
    };
    const app = createApp(index, {
      avl: () => new Uint8Array(),
      feeds: () => [],
      recordActivity: vi.fn(),
      transitclock: () => transitclock,
    });

    const response = await app.request("/api/feeds");
    const body = (await response.json()) as {
      transitclock: typeof transitclock;
    };

    expect(body.transitclock).toEqual({
      configured: true,
      lastSuccessAt: 1790000000,
      lastFailureAt: 1789999900,
      lastError: "transitclock predictions -> HTTP 500",
      consecutiveFailures: 2,
      circuitOpenUntil: null,
    });
  });

  test("reports transitclock as unconfigured when no handler is wired", async () => {
    const unconfigured = {
      configured: false,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
    };

    const realtimeResponse = await realtimeApp().request("/api/feeds");
    const realtimeBody = (await realtimeResponse.json()) as {
      transitclock: unknown;
    };
    const plainResponse = await get("/api/feeds");
    const plainBody = (await plainResponse.json()) as {
      transitclock: unknown;
    };

    expect(realtimeBody.transitclock).toEqual(unconfigured);
    expect(plainBody.transitclock).toEqual(unconfigured);
  });

  test("counts API traffic towards the activity gate", async () => {
    const recordActivity = vi.fn();
    const app = createApp(index, {
      avl: () => new Uint8Array(),
      feeds: () => [],
      recordActivity,
    });

    await app.request("/api/health");

    expect(recordActivity).toHaveBeenCalled();
  });

  test("503s on /avl when no poller is wired", async () => {
    expect((await get("/avl")).status).toBe(503);
  });

  test("serves scheduled arrivals and 503s /avl when the live path is disabled", async () => {
    const appWithoutPoller = createApp(index, {
      avl: undefined,
      feeds: () => [],
      recordActivity: vi.fn(),
      arrivals: async () => [
        {
          routeId: "B1000",
          routeShortName: "SUNWAY LINE",
          routeColor: "21618C",
          routeTextColor: "FFFFFF",
          directionId: "0",
          headsign: "Sunway",
          provenance: "scheduled_headway" as const,
          etaSec: null,
          ageSec: null,
          headwaySec: 360,
          serviceStart: "06:30",
          serviceEnd: "00:30 (+1)",
        },
      ],
    });

    expect((await appWithoutPoller.request("/avl")).status).toBe(503);

    const response = await appWithoutPoller.request(
      "/api/stops/1005840/arrivals",
    );
    const body = (await response.json()) as {
      arrivals: { provenance: string; headwaySec: number }[];
      vehicles: unknown[];
    };

    expect(response.status).toBe(200);
    expect(body.arrivals[0]).toMatchObject({
      provenance: "scheduled_headway",
      headwaySec: 360,
    });
    expect(body.vehicles).toEqual([]);
  });
});

describe("static front end", () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "tracker-dist-"));
    writeFileSync(
      join(root, "index.html"),
      "<!doctype html><title>Rapid Arrivals</title>",
    );
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "assets", "app.js"), "console.log('app');");
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const staticApp = () => createApp(index, undefined, { staticRoot: root });

  test("serves index.html at /", async () => {
    const response = await staticApp().request("/");

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Rapid Arrivals");
  });

  test("serves built assets with a JavaScript content type", async () => {
    const response = await staticApp().request("/assets/app.js");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("javascript");
    expect(await response.text()).toBe("console.log('app');");
  });

  test("keeps API routes working alongside static files", async () => {
    const response = await staticApp().request("/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("GET /api/stops/:id/arrivals", () => {
  const appWithArrivals = () =>
    createApp(index, {
      avl: () => new Uint8Array(),
      feeds: () => [],
      recordActivity: vi.fn(),
      arrivals: async () => [
        {
          routeId: "R1",
          routeShortName: "1",
          routeColor: "",
          routeTextColor: "",
          directionId: "0",
          headsign: "H",
          provenance: "live" as const,
          etaSec: 120,
          ageSec: 30,
          vehicleId: "V1",
        },
      ],
    });

  test("returns the stop, rows and attribution", async () => {
    const response = await appWithArrivals().request(
      "/api/stops/1005840/arrivals",
    );
    const body = (await response.json()) as {
      stop: {
        id: string;
        name: string;
        lat: number;
        lon: number;
        fareSupported: boolean;
      };
      serverTime: string;
      arrivals: { provenance: string; etaSec: number }[];
      vehicles: unknown[];
      attribution: string;
    };
    const stop = index.stopById.get("1005840");

    expect(response.status).toBe(200);
    expect(body.stop).toEqual({
      id: "1005840",
      name: stop?.name,
      lat: stop?.lat,
      lon: stop?.lon,
      fareSupported: false,
    });
    expect(typeof body.stop.lat).toBe("number");
    expect(typeof body.stop.lon).toBe("number");
    expect(body.arrivals[0]).toMatchObject({
      provenance: "live",
      etaSec: 120,
    });
    expect(body.vehicles).toEqual([]);
    expect(body.attribution).toContain("data.gov.my");
    expect(Number.isNaN(Date.parse(body.serverTime))).toBe(false);
  });

  test("marks a rail stop as fare-supported", async () => {
    const response = await appWithArrivals().request(
      "/api/stops/KG16/arrivals",
    );
    const body = (await response.json()) as {
      stop: { id: string; fareSupported: boolean };
    };

    expect(response.status).toBe(200);
    expect(body.stop).toMatchObject({ id: "KG16", fareSupported: true });
  });

  test("returns an empty vehicles array when no realtime handler is wired", async () => {
    const body = await json<{ arrivals: unknown[]; vehicles: unknown[] }>(
      "/api/stops/1005840/arrivals",
    );

    expect(body.arrivals).toEqual([]);
    expect(body.vehicles).toEqual([]);
  });

  test("includes nearby vehicles from the poller", async () => {
    const app = createApp(index, {
      avl: () => new Uint8Array(),
      feeds: () => [],
      recordActivity: vi.fn(),
      positions: () => [
        {
          feed: "rapid-bus-kl",
          vehicleId: "V1",
          tripId: "weekday_B1000_B100002_0",
          routeId: "B1000",
          lat: 3.082856,
          lon: 101.612238,
          bearing: 45,
          speed: 3,
          timestamp: 1_800_000_000,
        },
      ],
    });

    const response = await app.request("/api/stops/1005840/arrivals");
    const body = (await response.json()) as {
      vehicles: {
        vehicleId: string;
        routeId: string;
        routeShortName: string;
        routeColor: string;
        routeTextColor: string;
        lat: number;
        lon: number;
        bearing: number | null;
        reportedAt: string;
      }[];
    };

    expect(response.status).toBe(200);
    expect(body.vehicles).toEqual([
      {
        vehicleId: "V1",
        routeId: "B1000",
        routeShortName: "SUNWAY LINE",
        routeColor: "21618C",
        routeTextColor: "FFFFFF",
        lat: 3.082856,
        lon: 101.612238,
        bearing: 45,
        reportedAt: new Date(1_800_000_000 * 1000).toISOString(),
      },
    ]);
  });

  test("404s for an unknown stop", async () => {
    expect(
      (await appWithArrivals().request("/api/stops/nope/arrivals")).status,
    ).toBe(404);
  });
});

describe("per-IP rate limiting", () => {
  const limitedApp = (options: { trustProxy?: boolean } = {}) => {
    const recordActivity = vi.fn();
    const app = createApp(
      index,
      {
        avl: () => new Uint8Array([1, 2, 3]),
        feeds: () => [],
        recordActivity,
      },
      {
        rateLimit: createRateLimiter({
          perMinute: 60,
          burst: 2,
          now: () => 0,
        }),
        trustProxy: options.trustProxy ?? true,
      },
    );
    return { app, recordActivity };
  };

  const hit = (app: ReturnType<typeof createApp>, path: string, ip: string) =>
    app.request(path, { headers: { "X-Forwarded-For": ip } });

  test("limits each forwarded client IP independently", async () => {
    const { app } = limitedApp();

    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(200);
    expect((await hit(app, "/api/health", "2.2.2.2")).status).toBe(200);
    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(200);
    expect((await hit(app, "/api/health", "2.2.2.2")).status).toBe(200);
    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(429);
  });

  test("answers 429 with a JSON error and whole-second Retry-After", async () => {
    const { app } = limitedApp();
    await hit(app, "/api/health", "1.1.1.1");
    await hit(app, "/api/health", "1.1.1.1");

    const response = await hit(app, "/api/health", "1.1.1.1");

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "too many requests" });
    const retryAfter = response.headers.get("retry-after");
    expect(retryAfter).toMatch(/^\d+$/);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });

  test("a throttled request does not count towards the activity gate", async () => {
    const { app, recordActivity } = limitedApp();
    await hit(app, "/api/health", "1.1.1.1");
    await hit(app, "/api/health", "1.1.1.1");
    recordActivity.mockClear();

    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(429);
    expect(recordActivity).not.toHaveBeenCalled();

    expect((await hit(app, "/api/health", "2.2.2.2")).status).toBe(200);
    expect(recordActivity).toHaveBeenCalledTimes(1);
  });

  test("never throttles /avl and does not spend the API budget on it", async () => {
    const { app } = limitedApp();

    for (let i = 0; i < 5; i++) {
      expect((await hit(app, "/avl", "1.1.1.1")).status).toBe(200);
    }
    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(200);
    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(200);
    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(429);
  });

  test("ignores X-Forwarded-For when proxy trust is off", async () => {
    const { app } = limitedApp({ trustProxy: false });

    expect((await hit(app, "/api/health", "1.1.1.1")).status).toBe(200);
    expect((await hit(app, "/api/health", "2.2.2.2")).status).toBe(200);
    expect((await hit(app, "/api/health", "3.3.3.3")).status).toBe(429);
  });

  test("leaves /api/* unthrottled when no limiter is configured", async () => {
    for (let i = 0; i < 20; i++) {
      expect((await app.request("/api/health")).status).toBe(200);
    }
  });
});
