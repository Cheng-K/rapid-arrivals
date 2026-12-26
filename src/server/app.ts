import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import {
  isRailStop,
  listRoutes,
  nearestStops,
  parseRouteMode,
  routeDetail,
  routesForStop,
  searchFareStops,
  searchStops,
} from "./gtfs-index.ts";
import type { ArrivalRow } from "./adapter.ts";
import type { FareService } from "./fares.ts";
import type { GtfsIndex } from "./gtfs-index.ts";
import { vehiclesForStop } from "./positions.ts";
import type { VehiclePosition } from "./poller.ts";
import {
  unconfiguredTransitClockStatus,
  type TransitClockStatus,
} from "./transitclock.ts";
import { resolveClientIp, type RateLimiter } from "./rate-limit.ts";

const ATTRIBUTION = "Data by data.gov.my, CC BY 4.0";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export interface RealtimeHandlers {
  avl?: () => Uint8Array;
  feeds: () => unknown;
  recordActivity: () => void;
  arrivals?: (stopId: string) => Promise<ArrivalRow[]>;
  positions?: () => VehiclePosition[];
  transitclock?: () => TransitClockStatus;
}

export interface AppOptions {
  rateLimit?: RateLimiter;
  trustProxy?: boolean;
  staticRoot?: string;
  fares?: FareService;
}

export function createApp(
  index: GtfsIndex,
  realtime?: RealtimeHandlers,
  options?: AppOptions,
) {
  const app = new Hono();

  if (options?.rateLimit) {
    const limiter = options.rateLimit;
    const trustProxy = options.trustProxy ?? false;

    // Registered before the activity gate so throttled requests never wake the poller.
    app.use("/api/*", async (c, next) => {
      const result = limiter.check(resolveClientIp(c, trustProxy));
      if (!result.allowed) {
        c.header("Retry-After", String(result.retryAfterSec));
        return c.json({ error: "too many requests" }, 429);
      }
      await next();
    });
  }

  if (realtime) {
    // Client traffic only: TransitClock's own /avl polling must not count.
    app.use("/api/*", async (_c, next) => {
      realtime.recordActivity();
      await next();
    });
  }

  app.get("/api/health", (c) => c.json({ status: "ok" }));

  app.get("/api/feeds", (c) =>
    c.json({
      feeds: realtime?.feeds() ?? [],
      transitclock:
        realtime?.transitclock?.() ?? unconfiguredTransitClockStatus(),
    }),
  );

  app.get("/avl", (c) => {
    if (!realtime?.avl) {
      return c.json({ error: "realtime not configured" }, 503);
    }

    return new Response(realtime.avl().slice(), {
      headers: { "content-type": "application/x-protobuf" },
    });
  });

  app.get("/api/meta", (c) =>
    c.json({
      importedAt: index.importedAt,
      counts: index.counts,
      attribution: ATTRIBUTION,
    }),
  );

  app.get("/api/fares/stops", (c) => {
    const query = c.req.query("q");
    if (!query?.trim()) return c.json({ error: "provide q" }, 400);

    const limit = parseLimit(c.req.query("limit"));

    return c.json({
      stops: withRoutes(index, searchFareStops(index, query, limit)),
    });
  });

  app.get("/api/fares", async (c) => {
    const from = c.req.query("from")?.trim() ?? "";
    const to = c.req.query("to")?.trim() ?? "";

    if (!from || !to) {
      return c.json({ error: "from and to are required" }, 400);
    }
    if (!isRailStop(index, from) || !isRailStop(index, to)) {
      return c.json({ error: "unsupported stop" }, 400);
    }
    if (from === to) {
      return c.json({ error: "from and to must be different" }, 400);
    }
    const fareService = options?.fares;
    if (!fareService) {
      return c.json({ error: "fare service unavailable" }, 503);
    }

    try {
      return c.json({ fares: await fareService.fares(from, to) });
    } catch {
      return c.json({ error: "fare service unavailable" }, 502);
    }
  });

  app.get("/api/stops", (c) => {
    const limit = parseLimit(c.req.query("limit"));
    const query = c.req.query("q");
    const lat = c.req.query("lat");
    const lon = c.req.query("lon");
    const kind = c.req.query("kind");

    if (lat !== undefined && lon !== undefined) {
      const latitude = Number(lat);
      const longitude = Number(lon);

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return c.json({ error: "lat and lon must be numbers" }, 400);
      }
      if (kind !== undefined && kind !== "rail" && kind !== "bus") {
        return c.json({ error: "unknown kind" }, 400);
      }

      return c.json({
        stops: withRoutes(
          index,
          nearestStops(index, latitude, longitude, limit, kind),
        ),
      });
    }

    if (kind !== undefined) {
      return c.json({ error: "kind requires lat and lon" }, 400);
    }

    if (!query) {
      return c.json({ error: "provide q, or lat and lon" }, 400);
    }

    return c.json({
      stops: withRoutes(index, searchStops(index, query, limit)),
    });
  });

  app.get("/api/stops/:id/arrivals", async (c) => {
    const stop = index.stopById.get(c.req.param("id"));
    if (!stop) return c.json({ error: "stop not found" }, 404);

    const arrivals = realtime?.arrivals ? await realtime.arrivals(stop.id) : [];
    const vehicles = realtime?.positions
      ? vehiclesForStop(index, stop, realtime.positions())
      : [];

    return c.json({
      stop: {
        id: stop.id,
        name: stop.name,
        lat: stop.lat,
        lon: stop.lon,
        fareSupported: isRailStop(index, stop.id),
      },
      serverTime: new Date().toISOString(),
      arrivals,
      vehicles,
      attribution: ATTRIBUTION,
    });
  });

  app.get("/api/stops/:id", (c) => {
    const stop = index.stopById.get(c.req.param("id"));
    if (!stop) return c.json({ error: "stop not found" }, 404);

    return c.json({ stop, routes: routesForStop(index, stop.id) });
  });

  app.get("/api/routes", (c) => {
    const modeParam = c.req.query("mode");
    const mode =
      modeParam === undefined ? undefined : parseRouteMode(modeParam);

    if (modeParam !== undefined && mode === undefined) {
      return c.json({ error: "unknown mode" }, 400);
    }

    return c.json({
      routes: listRoutes(index, { q: c.req.query("q"), mode }),
    });
  });

  app.get("/api/routes/:id", (c) => {
    const detail = routeDetail(index, c.req.param("id"));
    if (!detail) return c.json({ error: "route not found" }, 404);

    return c.json(detail);
  });

  if (options?.staticRoot) {
    app.use("/*", serveStatic({ root: options.staticRoot }));
  }

  return app;
}

function withRoutes<T extends { id: string }>(
  index: GtfsIndex,
  stops: T[],
): (T & { routes: ReturnType<typeof routesForStop> })[] {
  return stops.map((stop) => ({
    ...stop,
    routes: routesForStop(index, stop.id),
  }));
}

function parseLimit(value: string | undefined): number {
  const limit = Number(value ?? DEFAULT_LIMIT);
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;

  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}
