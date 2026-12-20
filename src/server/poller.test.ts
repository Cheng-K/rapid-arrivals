import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { realtimeUrl, UpstreamHttpError } from "../shared/upstream";
import { decodeFeed } from "../shared/realtime/avl";
import { sanitiseReports } from "../shared/realtime/sanitise";
import { createPoller } from "./poller";
import type { LogFields, Logger } from "./log";

const FIXTURES = join(import.meta.dirname, "../../test/fixtures/realtime");
const bytes = (feed: string) =>
  readFileSync(join(FIXTURES, `${feed}.midday.pb`));

const FEEDS = [
  { name: "rapid-bus-kl", url: realtimeUrl("rapid-bus-kl") },
  { name: "rapid-bus-mrtfeeder", url: realtimeUrl("rapid-bus-mrtfeeder") },
];

interface LogEntry {
  level: "info" | "warn" | "error";
  msg: string;
  fields: LogFields | undefined;
}

let now: number;
let active: boolean;
let fetchFeed: Mock<(url: string) => Promise<Uint8Array>>;
let governor: { tryTake: () => boolean };
let logs: LogEntry[];
let logger: Logger;
let poller: ReturnType<typeof createPoller>;

beforeEach(() => {
  now = 1_797_048_275;
  active = true;
  fetchFeed = vi.fn(async (url: string) =>
    url.includes("mrtfeeder")
      ? bytes("rapid-bus-mrtfeeder")
      : bytes("rapid-bus-kl"),
  );
  governor = { tryTake: () => true };
  logs = [];
  logger = {
    info: (msg, fields) => logs.push({ level: "info", msg, fields }),
    warn: (msg, fields) => logs.push({ level: "warn", msg, fields }),
    error: (msg, fields) => logs.push({ level: "error", msg, fields }),
  };

  poller = createPoller({
    feeds: FEEDS,
    fetchFeed,
    now: () => now,
    gate: { isActive: () => active },
    governor,
    logger,
  });
});

describe("pollOnce", () => {
  test("does nothing while no client has used the API", async () => {
    active = false;

    await poller.pollOnce();

    expect(fetchFeed).not.toHaveBeenCalled();
    expect(poller.summary().gateSkips).toBe(1);
    expect(poller.feeds()[0]?.lastPollAt).toBeNull();
  });

  test("polls every feed and keeps the sanitised reports", async () => {
    await poller.pollOnce();

    const [kl, mrt] = poller.feeds();
    expect(fetchFeed).toHaveBeenCalledTimes(2);
    expect(kl).toMatchObject({
      name: "rapid-bus-kl",
      entities: 67,
      accepted: 48,
      stale: false,
      lastError: null,
    });
    expect(kl?.dropped.duplicateTrip).toBe(19);
    expect(mrt?.accepted).toBe(105);
  });

  test("starts with no rate-limit history or backoff", async () => {
    await poller.pollOnce();

    for (const feed of poller.feeds()) {
      expect(feed.rateLimited).toBe(0);
      expect(feed.backoffUntil).toBeNull();
    }
  });

  test("serves one merged /avl feed from both caches", async () => {
    await poller.pollOnce();

    const merged = decodeFeed("merged", poller.avl());

    expect(merged.reports).toHaveLength(48 + 105);
    expect(merged.headerTimestamp).toBe(now);
  });

  test("keeps the last good data marked stale when a fetch fails", async () => {
    await poller.pollOnce();
    fetchFeed.mockRejectedValue(new Error("HTTP 503"));

    await poller.pollOnce();

    const [kl] = poller.feeds();
    expect(kl?.stale).toBe(true);
    expect(kl?.lastError).toContain("503");
    expect(decodeFeed("merged", poller.avl()).reports).toHaveLength(48 + 105);
  });

  test("exposes the age of a cached vehicle", async () => {
    await poller.pollOnce();
    const kept = sanitiseReports(
      decodeFeed("rapid-bus-kl", bytes("rapid-bus-kl")).reports,
      now,
    ).reports[0];

    expect(poller.vehicleAge(kept?.vehicleId ?? "", now)).toBe(
      now - (kept?.timestamp ?? 0),
    );
    expect(poller.vehicleAge("no-such-vehicle", now)).toBeNull();
  });

  test("does not call upstream when the governor has no token", async () => {
    await poller.pollOnce();
    fetchFeed.mockClear();
    governor.tryTake = () => false;

    await poller.pollOnce();

    expect(fetchFeed).not.toHaveBeenCalled();
    expect(poller.summary().governorSkips).toBe(2);
    expect(poller.feeds()[0]?.stale).toBe(true);
  });
});

describe("429 backoff", () => {
  const rejectKlWith429 = (retryAfterSeconds?: number) => {
    fetchFeed.mockImplementation(async (url: string) => {
      if (url === FEEDS[0]?.url) {
        throw new UpstreamHttpError(url, 429, retryAfterSeconds);
      }
      return bytes("rapid-bus-mrtfeeder");
    });
  };
  const restoreHealthyFetch = () => {
    fetchFeed.mockImplementation(async (url: string) =>
      url.includes("mrtfeeder")
        ? bytes("rapid-bus-mrtfeeder")
        : bytes("rapid-bus-kl"),
    );
  };

  test("429 marks only that feed stale, counts it, and backs off 60s", async () => {
    await poller.pollOnce();
    rejectKlWith429();

    await poller.pollOnce();

    const [kl, mrt] = poller.feeds();
    expect(kl).toMatchObject({
      stale: true,
      rateLimited: 1,
      backoffUntil: now + 60,
    });
    expect(kl?.lastError).toContain("HTTP 429");
    expect(mrt).toMatchObject({
      stale: false,
      lastError: null,
      rateLimited: 0,
    });
    expect(decodeFeed("merged", poller.avl()).reports).toHaveLength(48 + 105);
  });

  test("skips only the backed-off feed and consumes no governor token for it", async () => {
    await poller.pollOnce();
    rejectKlWith429();
    await poller.pollOnce();

    now += 30;
    const tryTake = vi.fn(() => true);
    governor.tryTake = tryTake;
    fetchFeed.mockClear();
    fetchFeed.mockImplementation(async (url: string) => {
      if (url === FEEDS[0]?.url) throw new Error("should not fetch kl");
      return bytes("rapid-bus-mrtfeeder");
    });

    await poller.pollOnce();

    expect(fetchFeed).toHaveBeenCalledTimes(1);
    expect(fetchFeed).toHaveBeenCalledWith(FEEDS[1]?.url);
    expect(tryTake).toHaveBeenCalledTimes(1);
    const [kl, mrt] = poller.feeds();
    expect(kl).toMatchObject({
      stale: true,
      rateLimited: 1,
      backoffUntil: now + 30,
    });
    expect(mrt).toMatchObject({ stale: false, lastSuccessAt: now });
    expect(decodeFeed("merged", poller.avl()).reports).toHaveLength(48 + 105);
  });

  test("recovers when backoff expires and resets the 429 streak on success", async () => {
    await poller.pollOnce();
    rejectKlWith429();
    await poller.pollOnce();

    now += 60;
    restoreHealthyFetch();
    await poller.pollOnce();

    expect(poller.feeds()[0]).toMatchObject({
      stale: false,
      lastError: null,
      rateLimited: 1,
      backoffUntil: null,
      lastSuccessAt: now,
    });

    now += 60;
    rejectKlWith429();
    await poller.pollOnce();

    expect(poller.feeds()[0]).toMatchObject({
      stale: true,
      rateLimited: 2,
      backoffUntil: now + 60,
    });
  });

  test("clears an expired backoff on a later non-429 failure", async () => {
    await poller.pollOnce();
    rejectKlWith429();
    await poller.pollOnce();

    now += 60;
    fetchFeed.mockImplementation(async (url: string) => {
      if (url === FEEDS[0]?.url) throw new UpstreamHttpError(url, 500);
      return bytes("rapid-bus-mrtfeeder");
    });
    await poller.pollOnce();

    expect(poller.feeds()[0]).toMatchObject({
      stale: true,
      rateLimited: 1,
      backoffUntil: null,
    });
  });

  test("doubles backoff on each consecutive 429 and caps it at 300s", async () => {
    await poller.pollOnce();
    rejectKlWith429();

    const backoffs: number[] = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      await poller.pollOnce();
      const backoffUntil = poller.feeds()[0]?.backoffUntil ?? 0;
      backoffs.push(backoffUntil - now);
      now = backoffUntil;
    }

    expect(backoffs).toEqual([60, 120, 240, 300, 300]);
    expect(poller.feeds()[0]?.rateLimited).toBe(5);
  });

  test("Retry-After seconds override the default backoff", async () => {
    await poller.pollOnce();
    rejectKlWith429(15);

    await poller.pollOnce();

    expect(poller.feeds()[0]?.backoffUntil).toBe(now + 15);

    now += 14;
    fetchFeed.mockClear();
    await poller.pollOnce();
    expect(fetchFeed).not.toHaveBeenCalledWith(FEEDS[0]?.url);

    now += 1;
    restoreHealthyFetch();
    await poller.pollOnce();
    expect(poller.feeds()[0]).toMatchObject({
      stale: false,
      backoffUntil: null,
      lastError: null,
    });
  });

  test("does not log while a feed is skipped for backoff", async () => {
    await poller.pollOnce();
    rejectKlWith429();
    await poller.pollOnce();
    logs.length = 0;

    now += 30;
    await poller.pollOnce();

    expect(
      logs.filter((entry) => entry.fields?.feed === "rapid-bus-kl"),
    ).toEqual([]);
  });

  test("logs the 429 with rateLimited count and backoff seconds", async () => {
    rejectKlWith429(45);

    await poller.pollOnce();

    expect(logs).toContainEqual({
      level: "warn",
      msg: "feed poll failed",
      fields: {
        feed: "rapid-bus-kl",
        error: `${FEEDS[0]?.url} -> HTTP 429`,
        stale: true,
        rateLimited: 1,
        backoffSec: 45,
      },
    });
  });
});

describe("failure isolation", () => {
  type Failure = (url: string) => Promise<Uint8Array>;
  const failures: [string, Failure][] = [
    ["404", async (url) => Promise.reject(new UpstreamHttpError(url, 404))],
    ["500", async (url) => Promise.reject(new UpstreamHttpError(url, 500))],
    [
      "timeout",
      async (url) =>
        Promise.reject(new Error(`${url} -> timeout after 10000ms`)),
    ],
    ["malformed protobuf", async () => new Uint8Array([1, 2, 3])],
    [
      "truncated protobuf",
      async () => {
        const full = bytes("rapid-bus-kl");
        return full.subarray(0, Math.floor(full.length / 2));
      },
    ],
  ];

  test.each(failures)(
    "isolates a %s failure from the other feed and logs a warning",
    async (_label, fail) => {
      await poller.pollOnce();
      logs.length = 0;
      fetchFeed.mockImplementation(async (url: string) => {
        if (url === FEEDS[0]?.url) return fail(url);
        return bytes("rapid-bus-mrtfeeder");
      });

      await poller.pollOnce();

      const [kl, mrt] = poller.feeds();
      expect(kl).toMatchObject({
        stale: true,
        accepted: 48,
        rateLimited: 0,
        backoffUntil: null,
      });
      expect(kl?.lastError).toBeTruthy();
      expect(mrt).toMatchObject({
        stale: false,
        lastError: null,
        accepted: 105,
      });
      expect(decodeFeed("merged", poller.avl()).reports).toHaveLength(48 + 105);
      expect(logs).toContainEqual({
        level: "warn",
        msg: "feed poll failed",
        fields: {
          feed: "rapid-bus-kl",
          error: kl?.lastError,
          stale: true,
        },
      });
    },
  );
});

describe("logging", () => {
  test("logs every successful poll with counts and drop reasons", async () => {
    await poller.pollOnce();

    expect(logs).toEqual([
      {
        level: "info",
        msg: "feed polled",
        fields: {
          feed: "rapid-bus-kl",
          entities: 67,
          accepted: 48,
          dropped: poller.feeds()[0]?.dropped,
        },
      },
      {
        level: "info",
        msg: "feed polled",
        fields: {
          feed: "rapid-bus-mrtfeeder",
          entities: poller.feeds()[1]?.entities,
          accepted: 105,
          dropped: poller.feeds()[1]?.dropped,
        },
      },
    ]);
  });

  test("does not log while the activity gate is idle", async () => {
    active = false;

    await poller.pollOnce();

    expect(logs).toEqual([]);
  });

  test("logs a warning when the governor skips a feed", async () => {
    governor.tryTake = () => false;

    await poller.pollOnce();

    expect(logs).toEqual([
      {
        level: "warn",
        msg: "feed poll skipped",
        fields: { feed: "rapid-bus-kl", reason: "governor" },
      },
      {
        level: "warn",
        msg: "feed poll skipped",
        fields: { feed: "rapid-bus-mrtfeeder", reason: "governor" },
      },
    ]);
  });
});

describe("activity gate", () => {
  test("one API request keeps polling alive for five minutes", async () => {
    const { createActivityGate } = await import("../shared/realtime/gate");
    const gate = createActivityGate(() => now, 300);

    expect(gate.isActive()).toBe(false);
    gate.record();
    expect(gate.isActive()).toBe(true);

    now += 301;
    expect(gate.isActive()).toBe(false);
  });
});
