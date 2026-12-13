import { describe, expect, test, vi } from "vitest";
import { createTransitClockClient } from "./transitclock";

const body = {
  predictions: [
    {
      routeId: "U7718",
      routeShortName: "771",
      routeName: "771 - Subang Mewah USJ 1 ~ Desa Mentari",
      dest: [
        {
          dir: "0",
          headsign: "SJ629 TAMAN PERINDUSTRIAN USJ1",
          pred: [{ time: 1797052939, vehicle: "JRJ7842" }],
        },
      ],
    },
  ],
};

describe("createTransitClockClient", () => {
  test("parses a real prediction body into live predictions", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(body), { status: 200 }),
    );
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
    });

    const rows = await client.predictions("1000846");

    expect(rows).toEqual([
      {
        routeId: "U7718",
        routeShortName: "771",
        directionId: "0",
        headsign: "SJ629 TAMAN PERINDUSTRIAN USJ1",
        time: 1797052939,
        vehicleId: "JRJ7842",
      },
    ]);
  });

  test("uses the key and agency segments, and rejects non-200", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("nope", { status: 500 }),
    );
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080/",
      apiKey: "secret",
      fetchImpl,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      "http://localhost:8080/api/v1/key/secret/agency/1/command/predictions?s=1000846&numPreds=6",
    );
  });
});
