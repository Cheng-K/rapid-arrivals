import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { realtimeUrl } from "../shared/upstream";
import { decodeFeed } from "../shared/realtime/avl";
import { sanitiseReports } from "../shared/realtime/sanitise";
import { createPoller } from "./poller";

const FIXTURES = join(import.meta.dirname, "../../test/fixtures/realtime");
const bytes = (feed: string) =>
  readFileSync(join(FIXTURES, `${feed}.midday.pb`));

const FEEDS = [
  { name: "rapid-bus-kl", url: realtimeUrl("rapid-bus-kl") },
  { name: "rapid-bus-mrtfeeder", url: realtimeUrl("rapid-bus-mrtfeeder") },
];

let now: number;
let active: boolean;
let fetchFeed: Mock<(url: string) => Promise<Uint8Array>>;
let governor: { tryTake: () => boolean };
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

  poller = createPoller({
    feeds: FEEDS,
    fetchFeed,
    now: () => now,
    gate: { isActive: () => active },
    governor,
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
