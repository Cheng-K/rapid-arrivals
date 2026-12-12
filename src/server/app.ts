import { Hono } from "hono";
import { nearestStops, searchStops } from "./gtfs-index.ts";
import type { GtfsIndex } from "./gtfs-index.ts";

const ATTRIBUTION = "Data by data.gov.my, CC BY 4.0";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export function createApp(index: GtfsIndex) {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ status: "ok" }));

  app.get("/api/meta", (c) =>
    c.json({
      importedAt: index.importedAt,
      counts: index.counts,
      attribution: ATTRIBUTION,
    }),
  );

  app.get("/api/stops", (c) => {
    const limit = parseLimit(c.req.query("limit"));
    const query = c.req.query("q");
    const lat = c.req.query("lat");
    const lon = c.req.query("lon");

    if (lat !== undefined && lon !== undefined) {
      const latitude = Number(lat);
      const longitude = Number(lon);

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return c.json({ error: "lat and lon must be numbers" }, 400);
      }

      return c.json({ stops: nearestStops(index, latitude, longitude, limit) });
    }

    if (!query) {
      return c.json({ error: "provide q, or lat and lon" }, 400);
    }

    return c.json({ stops: searchStops(index, query, limit) });
  });

  app.get("/api/stops/:id", (c) => {
    const stop = index.stopById.get(c.req.param("id"));
    if (!stop) return c.json({ error: "stop not found" }, 404);

    const routes = (index.routeIdsByStop.get(stop.id) ?? [])
      .map((id) => index.routeById.get(id))
      .filter((route) => route !== undefined);

    return c.json({ stop, routes });
  });

  return app;
}

function parseLimit(value: string | undefined): number {
  const limit = Number(value ?? DEFAULT_LIMIT);
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;

  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}
