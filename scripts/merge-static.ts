import { mkdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseTable } from "../src/shared/gtfs/csv.ts";
import { mergeFeeds, type FeedTables } from "../src/shared/gtfs/normalise.ts";
import { publishZip } from "../src/shared/gtfs/publish.ts";
import { readZipEntries } from "../src/shared/gtfs/zip.ts";
import { fetchUpstreamBytes, staticUrl } from "../src/shared/upstream.ts";

const FIXTURES = join(import.meta.dirname, "..", "test", "fixtures", "static");

const FEEDS = [
  {
    name: "rapid-bus-kl",
    agencyId: "rapidkl",
    category: "rapid-bus-kl",
    zip: "rapid-bus-kl.zip",
  },
  {
    name: "rapid-bus-mrtfeeder",
    agencyId: "rapidkl-mrtfeeder",
    category: "rapid-bus-mrtfeeder",
    zip: "rapid-bus-mrtfeeder.zip",
  },
  {
    name: "rapid-rail-kl",
    agencyId: "rapidrail",
    category: "rapid-rail-kl",
    zip: "rapid-rail-kl.zip",
  },
];

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
if (outIndex !== -1 && !args[outIndex + 1]) {
  throw new Error("--out needs a path");
}
const out = resolve(
  outIndex === -1 ? ".deploy/gtfs.zip" : (args[outIndex + 1] ?? ""),
);
const download = args.includes("--download");

function withFeedContext(feedName: string, error: unknown): unknown {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes(feedName)) return error;

  return new Error(`${feedName}: ${message}`, { cause: error });
}

async function load(feed: (typeof FEEDS)[number]): Promise<FeedTables> {
  try {
    const bytes = download
      ? await downloadZip(feed.category)
      : await readFile(join(FIXTURES, feed.zip));
    const entries = readZipEntries(bytes);
    const tables = Object.fromEntries(
      Object.entries(entries).map(([file, text]) => [file, parseTable(text)]),
    );

    return { name: feed.name, agencyId: feed.agencyId, tables };
  } catch (error) {
    throw withFeedContext(feed.name, error);
  }
}

async function downloadZip(category: string): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    bytes = await fetchUpstreamBytes(staticUrl(category), {
      timeoutMs: 30_000,
    });
  } catch (error) {
    throw withFeedContext(category, error);
  }

  if (bytes.byteLength === 0) {
    throw new Error(`${category}: empty response body`);
  }

  return bytes;
}

try {
  const merged = mergeFeeds(await Promise.all(FEEDS.map(load)));

  await mkdir(dirname(out), { recursive: true });
  await publishZip(merged, out);

  const counts = ["stops", "routes", "trips", "stop_times"]
    .map((file) => `${merged[`${file}.txt`].length} ${file}`)
    .join(", ");
  console.log(
    `${out} — ${counts} (from ${download ? "upstream" : "fixtures"})`,
  );
} catch (error) {
  console.error(
    `merge failed, previous archive left in place: ${
      error instanceof Error ? error.message : error
    }`,
  );
  process.exitCode = 1;
}
