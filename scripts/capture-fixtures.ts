import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { realtimeUrl, staticUrl } from "../src/shared/upstream.ts";

const FEEDS = ["rapid-bus-kl", "rapid-bus-mrtfeeder"];
const FIXTURES = join(import.meta.dirname, "..", "test", "fixtures");

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};

const slot = option("slot") ?? "manual";
const only = option("feed");
const probe = args.includes("--probe");

if (!/^[a-z0-9-]+$/.test(slot)) {
  throw new Error(
    `--slot must be a slug like peak or late-night, got "${slot}"`,
  );
}
if (only && !FEEDS.includes(only)) {
  throw new Error(`--feed must be one of ${FEEDS.join(", ")}, got "${only}"`);
}

const feeds = only ? [only] : FEEDS;
const realtimePath = (feed: string) =>
  join(FIXTURES, "realtime", `${feed}.${slot}.pb`);
const staticPath = (feed: string) => join(FIXTURES, "static", `${feed}.zip`);

const staticMissing = feeds.filter((feed) => !existsSync(staticPath(feed)));
const planned =
  feeds.length + staticMissing.length + (probe ? feeds.length : 0);
if (planned > 4) {
  console.warn(
    `warning: ${planned} upstream requests in this run. Sustained limit is 4/min, ` +
      `observed burst ceiling ~6. If it 429s, re-run with a single --feed.`,
  );
}

const evidence: Record<string, object> = {};

for (const feed of feeds) {
  evidence[`realtime:${feed}:${slot}`] = await capture(
    realtimeUrl(feed),
    realtimePath(feed),
  );

  if (staticMissing.includes(feed)) {
    evidence[`static:${feed}`] = await capture(
      staticUrl(feed),
      staticPath(feed),
    );
  } else {
    console.log(`${staticPath(feed)} — already captured, skipped`);
  }

  if (probe) {
    // Deliberately unslashed: the 301 this verifies is what the unit test prevents.
    evidence[`probe:${feed}`] = await probeRedirect(
      realtimeUrl(feed).replace("/?", "?"),
    );
  }
}

const evidencePath = join(FIXTURES, "evidence.json");
const previous: object = existsSync(evidencePath)
  ? JSON.parse(await readFile(evidencePath, "utf8"))
  : {};
await writeFile(
  evidencePath,
  `${JSON.stringify({ ...previous, ...evidence }, null, 2)}\n`,
);
console.log(
  `${evidencePath} — ${Object.keys(evidence).length} entries updated`,
);

async function capture(url: string, path: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error(`${url} -> empty body`);

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  console.log(`${path} — ${bytes.byteLength} B, HTTP ${res.status}`);

  return {
    url,
    finalUrl: res.url,
    status: res.status,
    redirected: res.redirected,
    contentType: res.headers.get("content-type"),
    contentDisposition: res.headers.get("content-disposition"),
    allowOrigin: res.headers.get("access-control-allow-origin"),
    cfRay: res.headers.get("cf-ray"),
    date: res.headers.get("date"),
    bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    fetchedAt: new Date().toISOString(),
  };
}

async function probeRedirect(url: string) {
  const res = await fetch(url, { redirect: "manual" });
  const location = res.headers.get("location");
  console.log(`probe ${url} -> HTTP ${res.status}, location: ${location}`);
  return {
    url,
    status: res.status,
    location,
    fetchedAt: new Date().toISOString(),
  };
}
