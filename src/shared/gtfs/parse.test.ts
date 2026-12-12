import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parseTable } from "./csv";
import { parseGtfsTime } from "./time";
import { readZipEntries } from "./zip";

const fixture = (name: string) =>
  readFileSync(
    join(import.meta.dirname, "../../../test/fixtures/static", name),
  );

describe("parseGtfsTime", () => {
  test("parses a departure within the service day", () => {
    expect(parseGtfsTime("06:15:00")).toBe(22500);
  });

  test("keeps post-midnight service as seconds past midnight", () => {
    expect(parseGtfsTime("25:30:00")).toBe(91800);
  });

  test("rejects a malformed time instead of guessing", () => {
    expect(() => parseGtfsTime("6:15")).toThrow();
  });
});

describe("readZipEntries + parseTable", () => {
  test("maps the reordered mrtfeeder trips.txt header", () => {
    const tables = readZipEntries(fixture("rapid-bus-mrtfeeder.zip"));
    const trips = parseTable(tables["trips.txt"]);
    const trip = trips.find((row) => row.trip_id === "261030010049S10");

    expect(trip?.shape_id).toBe("1000000061");
    expect(trip?.trip_headsign).toBe("MRT SURIAN - SEK 11 KOTA DAMANSARA");
    expect(trip?.direction_id).toBe("0");
  });

  test("keeps a quoted comma inside a field", () => {
    const tables = readZipEntries(fixture("rapid-bus-kl.zip"));
    const routes = parseTable(tables["routes.txt"]);
    const route = routes.find((row) => row.route_id === "S0060");

    expect(route?.route_long_name).toBe(
      "Hentian Banting ~ Mitsui Outlet , KLIA 2",
    );
  });

  test("a truncated archive throws instead of yielding partial tables", () => {
    const truncated = fixture("rapid-bus-kl.zip").subarray(0, 1000);

    expect(() => readZipEntries(truncated)).toThrow();
  });
});
