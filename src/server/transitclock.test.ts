import { describe, expect, test, vi } from "vitest";
import type { LogFields, Logger } from "./log";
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

function createClock(start = 1000) {
  let now = start;

  return {
    now: () => now,
    advance: (seconds: number) => {
      now += seconds;
    },
  };
}

interface Warning {
  msg: string;
  fields: LogFields | undefined;
}

function createTestLogger() {
  const warnings: Warning[] = [];
  const logger: Logger = {
    info: () => {},
    warn: (msg, fields) => warnings.push({ msg, fields }),
    error: () => {},
  };

  return { logger, warnings };
}

const failWith = (status: number) =>
  vi.fn<typeof fetch>(async () => new Response("nope", { status }));

describe("resilience", () => {
  test("times out a hung prediction with a clear message and an abort signal", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new DOMException(
        "The operation was aborted due to timeout",
        "TimeoutError",
      );
    });
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(
      "transitclock predictions -> timeout after 2000ms",
    );
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(client.status().lastError).toBe(
      "transitclock predictions -> timeout after 2000ms",
    );
  });

  test("counts a JSON parse error as a failure", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("not json", { status: 200 }),
    );
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: createClock(1000).now,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(SyntaxError);
    expect(client.status().consecutiveFailures).toBe(1);
    expect(client.status().lastFailureAt).toBe(1000);
  });

  test("opens the circuit after the failure threshold and skips fetch during the cooldown", async () => {
    const clock = createClock(1000);
    const fetchImpl = failWith(500);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    expect(client.status().circuitOpenUntil).toBeNull();

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(client.status()).toEqual({
      configured: true,
      lastSuccessAt: null,
      lastFailureAt: 1000,
      lastError: "transitclock predictions -> HTTP 500",
      consecutiveFailures: 3,
      circuitOpenUntil: 1030,
    });

    clock.advance(29);
    await expect(client.predictions("1000846")).rejects.toThrow(
      "transitclock circuit open",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  test("after the cooldown an attempt runs and success resets the status", async () => {
    const clock = createClock(1000);
    const fetchImpl = failWith(500);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    await expect(client.predictions("1000846")).rejects.toThrow(/500/);

    clock.advance(30);
    fetchImpl.mockImplementation(
      async () => new Response(JSON.stringify(body), { status: 200 }),
    );

    const rows = await client.predictions("1000846");

    expect(rows).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(client.status()).toEqual({
      configured: true,
      lastSuccessAt: 1030,
      lastFailureAt: 1000,
      lastError: null,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
    });
  });

  test("a failed half-open attempt reopens the circuit for another cooldown", async () => {
    const clock = createClock(1000);
    const fetchImpl = failWith(503);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/503/);
    await expect(client.predictions("1000846")).rejects.toThrow(/503/);
    await expect(client.predictions("1000846")).rejects.toThrow(/503/);

    clock.advance(30);
    await expect(client.predictions("1000846")).rejects.toThrow(/503/);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(client.status().consecutiveFailures).toBe(4);
    expect(client.status().circuitOpenUntil).toBe(1060);

    clock.advance(29);
    await expect(client.predictions("1000846")).rejects.toThrow(
      "transitclock circuit open",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  test("status starts configured and idle, and returns a copy of the latest failure", async () => {
    const clock = createClock(2000);
    const fetchImpl = failWith(503);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
    });

    expect(client.status()).toEqual({
      configured: true,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/503/);

    const snapshot = client.status();
    expect(snapshot).toEqual({
      configured: true,
      lastSuccessAt: null,
      lastFailureAt: 2000,
      lastError: "transitclock predictions -> HTTP 503",
      consecutiveFailures: 1,
      circuitOpenUntil: null,
    });

    snapshot.consecutiveFailures = 99;
    snapshot.circuitOpenUntil = 9999;
    expect(client.status()).toEqual({
      configured: true,
      lastSuccessAt: null,
      lastFailureAt: 2000,
      lastError: "transitclock predictions -> HTTP 503",
      consecutiveFailures: 1,
      circuitOpenUntil: null,
    });
  });

  test("warns with structured failure fields only for attempted calls", async () => {
    const clock = createClock(1000);
    const { logger, warnings } = createTestLogger();
    const fetchImpl = failWith(500);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
      logger,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    await expect(client.predictions("1000846")).rejects.toThrow(/500/);

    expect(warnings).toEqual([
      {
        msg: "transitclock prediction failed",
        fields: {
          error: "transitclock predictions -> HTTP 500",
          consecutiveFailures: 1,
          circuitOpenUntil: null,
        },
      },
      {
        msg: "transitclock prediction failed",
        fields: {
          error: "transitclock predictions -> HTTP 500",
          consecutiveFailures: 2,
          circuitOpenUntil: null,
        },
      },
      {
        msg: "transitclock prediction failed",
        fields: {
          error: "transitclock predictions -> HTTP 500",
          consecutiveFailures: 3,
          circuitOpenUntil: 1030,
        },
      },
    ]);

    await expect(client.predictions("1000846")).rejects.toThrow(
      "transitclock circuit open",
    );
    expect(warnings).toHaveLength(3);
  });

  test("a success after a failure clears the error state", async () => {
    const clock = createClock(1000);
    const fetchImpl = failWith(500);
    const client = createTransitClockClient({
      baseUrl: "http://localhost:8080",
      apiKey: "k",
      fetchImpl,
      now: clock.now,
    });

    await expect(client.predictions("1000846")).rejects.toThrow(/500/);
    clock.advance(5);
    fetchImpl.mockImplementation(
      async () => new Response(JSON.stringify(body), { status: 200 }),
    );

    await client.predictions("1000846");

    expect(client.status()).toEqual({
      configured: true,
      lastSuccessAt: 1005,
      lastFailureAt: 1000,
      lastError: null,
      consecutiveFailures: 0,
      circuitOpenUntil: null,
    });
  });
});
