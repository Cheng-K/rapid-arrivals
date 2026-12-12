import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { parseTable } from "../shared/gtfs/csv.ts";
import { readZipEntries } from "../shared/gtfs/zip.ts";
import { createApp } from "./app.ts";
import { buildIndex } from "./gtfs-index.ts";

const zipPath = process.env.GTFS_ZIP ?? ".deploy/gtfs.zip";

const entries = readZipEntries(await readFile(zipPath));
const tables = Object.fromEntries(
  Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
);

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: createApp(buildIndex(tables)).fetch, port });

console.log(`listening on http://localhost:${port} — data from ${zipPath}`);
