import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { parseTable } from "../shared/gtfs/csv.ts";
import { readZipEntries } from "../shared/gtfs/zip.ts";
import { createActivityGate } from "../shared/realtime/gate.ts";
import { createGovernor } from "../shared/realtime/governor.ts";
import { realtimeUrl } from "../shared/upstream.ts";
import { createApp } from "./app.ts";
import { buildIndex } from "./gtfs-index.ts";
import { createPoller } from "./poller.ts";

const zipPath = process.env.GTFS_ZIP ?? ".deploy/gtfs.zip";
const categories = ["rapid-bus-kl", "rapid-bus-mrtfeeder"];
const pollIntervalMs = 60_000;

const entries = readZipEntries(await readFile(zipPath));
const tables = Object.fromEntries(
  Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
);

const now = () => Math.floor(Date.now() / 1000);
const gate = createActivityGate(now);
const poller = createPoller({
  feeds: categories.map((category) => ({
    name: category,
    url: realtimeUrl(category),
  })),
  fetchFeed: async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);

    return new Uint8Array(await response.arrayBuffer());
  },
  now,
  gate,
  governor: createGovernor(3.5, now),
});

const timer = setInterval(() => {
  void poller.pollOnce();
}, pollIntervalMs);

const port = Number(process.env.PORT ?? 3000);
serve({
  fetch: createApp(buildIndex(tables), {
    avl: poller.avl,
    feeds: poller.feeds,
    recordActivity: gate.record,
  }).fetch,
  port,
});

console.log(
  `listening on http://localhost:${port} — data from ${zipPath}, ` +
    `polling ${categories.length} feeds every ${pollIntervalMs / 1000}s while in use`,
);

process.on("SIGTERM", () => {
  clearInterval(timer);
  process.exit(0);
});
