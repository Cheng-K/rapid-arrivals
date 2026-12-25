import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { parseTable } from "../shared/gtfs/csv.ts";
import { buildSchedule } from "../shared/gtfs/schedule.ts";
import { readZipEntries } from "../shared/gtfs/zip.ts";
import { createActivityGate } from "../shared/realtime/gate.ts";
import { createGovernor } from "../shared/realtime/governor.ts";
import { fetchUpstreamBytes, realtimeUrl } from "../shared/upstream.ts";
import { arrivalsForStop } from "./adapter.ts";
import { createApp } from "./app.ts";
import { livePathEnabled } from "./config.ts";
import { createFareService } from "./fares.ts";
import { buildIndex } from "./gtfs-index.ts";
import { createPollLoop } from "./lifecycle.ts";
import { createLogger } from "./log.ts";
import { createPoller } from "./poller.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createTransitClockClient } from "./transitclock.ts";

const logger = createLogger();
const zipPath = process.env.GTFS_ZIP ?? ".deploy/gtfs.zip";
const categories = ["rapid-bus-kl", "rapid-bus-mrtfeeder"];
const pollIntervalMs = 60_000;
const shutdownTimeoutMs = 30_000;

const entries = readZipEntries(await readFile(zipPath));
const tables = Object.fromEntries(
  Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
);

const liveEnabled = livePathEnabled(process.env);
const now = () => Math.floor(Date.now() / 1000);
const gate = createActivityGate(now);
const poller = liveEnabled
  ? createPoller({
      feeds: categories.map((category) => ({
        name: category,
        url: realtimeUrl(category),
      })),
      fetchFeed: fetchUpstreamBytes,
      now,
      gate,
      governor: createGovernor(3.5, now),
      logger,
    })
  : undefined;

const pollLoop = poller
  ? createPollLoop({
      intervalMs: pollIntervalMs,
      pollOnce: () =>
        poller.pollOnce().catch((error) => {
          logger.error("poll loop failed", {
            error: error instanceof Error ? error.message : String(error),
          });
        }),
    })
  : undefined;

const schedule = buildSchedule(tables);
const transitclock =
  liveEnabled && process.env.TRANSITCLOCK_URL && process.env.TRANSITCLOCK_KEY
    ? createTransitClockClient({
        baseUrl: process.env.TRANSITCLOCK_URL,
        apiKey: process.env.TRANSITCLOCK_KEY,
        now,
        logger,
      })
    : undefined;

const index = buildIndex(tables);
const fares = createFareService();
const port = Number(process.env.PORT ?? 3000);
const server = serve({
  fetch: createApp(
    index,
    {
      avl: poller?.avl,
      positions: poller?.positions,
      feeds: () => poller?.feeds() ?? [],
      recordActivity: gate.record,
      arrivals: (stopId) =>
        arrivalsForStop(
          {
            schedule,
            transitclock,
            now: () => new Date(),
            ageForVehicle: (vehicleId) =>
              poller?.vehicleAge(vehicleId, now()) ?? null,
            routeColors: (routeId) => index.routeById.get(routeId),
          },
          stopId,
        ),
      transitclock: transitclock ? () => transitclock.status() : undefined,
    },
    {
      rateLimit: createRateLimiter(),
      trustProxy: process.env.TRUST_PROXY === "1",
      staticRoot: "./dist",
      fares,
    },
  ).fetch,
  port,
});

logger.info("server listening", {
  port,
  zipPath,
  feeds: categories.length,
  liveEnabled,
  pollIntervalSec: pollIntervalMs / 1000,
  transitclock: Boolean(transitclock),
});

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("shutting down", { signal });

  const hardExit = setTimeout(() => {
    logger.error("shutdown timed out", { timeoutMs: shutdownTimeoutMs });
    process.exit(1);
  }, shutdownTimeoutMs);
  hardExit.unref();

  try {
    await pollLoop?.stop();
  } catch (error) {
    logger.error("poll loop stop failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  server.close((error?: Error) => {
    clearTimeout(hardExit);
    if (error) {
      logger.error("server close failed", { error: error.message });
      process.exit(1);
      return;
    }
    logger.info("server stopped");
    process.exit(0);
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
