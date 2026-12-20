import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, test } from "vitest";
import { readZipEntries } from "../src/shared/gtfs/zip";

const REPO_ROOT = join(import.meta.dirname, "..");
const FIXTURES = join(REPO_ROOT, "test", "fixtures", "static");
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

type MergeResult = { code: number | null; stdout: string; stderr: string };

function runMerge(
  args: string[],
  options: { env?: Record<string, string>; preload?: string } = {},
): Promise<MergeResult> {
  const nodeArgs = [
    ...(options.preload
      ? [`--import=${pathToFileURL(options.preload).href}`]
      : []),
    "scripts/merge-static.ts",
    ...args,
  ];

  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, nodeArgs, {
      cwd: REPO_ROOT,
      env: { ...process.env, ...options.env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("close", (code) => resolvePromise({ code, stdout, stderr }));
  });
}

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "merge-static-"));
  tempDirs.push(dir);
  return dir;
}

async function writeFetchStub(dir: string): Promise<string> {
  const stubPath = join(dir, "fetch-stub.mjs");
  await writeFile(
    stubPath,
    `import { readFile } from "node:fs/promises";
import { join } from "node:path";

globalThis.fetch = async (url, init) => {
  if (!init?.signal) throw new Error("missing abort signal");
  const category = new URL(String(url)).searchParams.get("category");
  if (category === process.env.STUB_FAIL_CATEGORY) {
    if (process.env.STUB_FAIL_MODE === "network") {
      throw new TypeError("fetch failed");
    }
    if (process.env.STUB_FAIL_MODE === "truncated") {
      const bytes = await readFile(
        join(process.env.STUB_FIXTURES, category + ".zip"),
      );
      return new Response(bytes.subarray(0, 1000), { status: 200 });
    }
    return new Response(null, { status: Number(process.env.STUB_FAIL_STATUS) });
  }
  const bytes = await readFile(join(process.env.STUB_FIXTURES, category + ".zip"));
  return new Response(bytes, { status: 200 });
};
`,
  );
  return stubPath;
}

test("fixture merge writes a readable archive to the requested path", async () => {
  const dir = await makeTempDir();
  const out = join(dir, "nested", "gtfs.zip");

  const result = await runMerge(["--out", out]);

  expect(result.code).toBe(0);
  expect(result.stdout).toContain(`${out} — `);
  const entries = readZipEntries(await readFile(out));
  expect(entries["stops.txt"]?.split("\n").length).toBeGreaterThan(1);
  expect(entries["stop_times.txt"]?.split("\n").length).toBeGreaterThan(1);
  expect(entries["routes.txt"]).toContain("AG,rapidrail,AGL");
}, 20_000);

test("download mode fetches all three feeds with an abort signal", async () => {
  const dir = await makeTempDir();
  const out = join(dir, "gtfs.zip");
  const stub = await writeFetchStub(dir);

  const result = await runMerge(["--download", "--out", out], {
    preload: stub,
    env: { STUB_FIXTURES: FIXTURES },
  });

  expect(result.stderr).toBe("");
  expect(result.code).toBe(0);
  const entries = readZipEntries(await readFile(out));
  expect(entries["routes.txt"]).toContain("AG,rapidrail,AGL");
}, 20_000);

const downloadFailures: { label: string; env: Record<string, string> }[] = [
  {
    label: "HTTP 404",
    env: { STUB_FAIL_MODE: "status", STUB_FAIL_STATUS: "404" },
  },
  {
    label: "HTTP 500",
    env: { STUB_FAIL_MODE: "status", STUB_FAIL_STATUS: "500" },
  },
  { label: "network error", env: { STUB_FAIL_MODE: "network" } },
  { label: "truncated zip", env: { STUB_FAIL_MODE: "truncated" } },
];

test.each(downloadFailures)(
  "download failure ($label) names the failing feed and keeps the previous archive",
  async ({ env }) => {
    const dir = await makeTempDir();
    const out = join(dir, "gtfs.zip");
    const previous = Buffer.from("yesterday's archive");
    await writeFile(out, previous);
    const stub = await writeFetchStub(dir);

    const result = await runMerge(["--download", "--out", out], {
      preload: stub,
      env: {
        STUB_FIXTURES: FIXTURES,
        STUB_FAIL_CATEGORY: "rapid-bus-mrtfeeder",
        ...env,
      },
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("rapid-bus-mrtfeeder");
    expect(result.stderr).toContain("previous archive left in place");
    expect(await readFile(out)).toEqual(previous);
    await expect(access(`${out}.staging`)).rejects.toThrow();
  },
);
