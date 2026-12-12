import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { parseTable } from "./csv";
import type { Tables } from "./normalise";
import { publishZip, toCsv } from "./publish";
import { readZipEntries } from "./zip";

const tables: Tables = {
  "agency.txt": [
    {
      agency_id: "synthetic",
      agency_name: "Synthetic",
      agency_url: "https://example.org",
      agency_timezone: "Asia/Kuala_Lumpur",
      agency_phone: "",
      agency_lang: "en",
    },
  ],
  "stops.txt": [
    { stop_id: "s1", stop_name: "One", stop_lat: "3.0", stop_lon: "101.0" },
    { stop_id: "s2", stop_name: "Two", stop_lat: "3.1", stop_lon: "101.1" },
  ],
  "routes.txt": [{ route_id: "R", route_short_name: "R" }],
  "trips.txt": [{ trip_id: "t1", route_id: "R", shape_id: "sh1" }],
  "stop_times.txt": [{ trip_id: "t1", stop_id: "s1", stop_sequence: "1" }],
};

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "gtfs-publish-"));
});

describe("toCsv", () => {
  test("round-trips a field containing a comma and quotes", () => {
    const rows = [
      {
        route_id: "S0060",
        route_long_name: 'Hentian "Banting" ~ Mitsui Outlet , KLIA 2',
      },
    ];

    expect(parseTable(toCsv(rows, ["route_id", "route_long_name"]))).toEqual(
      rows,
    );
  });

  test("writes a header even when there are no rows", () => {
    expect(toCsv([], ["stop_id", "stop_name"])).toBe("stop_id,stop_name\n");
  });
});

describe("publishZip", () => {
  test("publishes a readable archive and leaves no staging file", async () => {
    const target = join(directory, "merged.zip");

    await publishZip(tables, target);

    const entries = readZipEntries(await readFile(target));
    expect(parseTable(entries["stops.txt"])).toHaveLength(2);
    expect(await readdir(directory)).toEqual(["merged.zip"]);
  });

  test("keeps the previous archive and removes staging when validation fails", async () => {
    const target = join(directory, "merged.zip");
    await writeFile(target, "previous archive bytes");

    const broken: Tables = { ...tables, "stops.txt": [] };

    await expect(publishZip(broken, target)).rejects.toThrow(/stops\.txt/);
    expect(await readFile(target, "utf8")).toBe("previous archive bytes");
    expect(await readdir(directory)).toEqual(["merged.zip"]);
  });
});
