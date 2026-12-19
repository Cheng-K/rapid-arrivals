import { describe, expect, test } from "vitest";
import type { Context } from "hono";
import { createRateLimiter, resolveClientIp } from "./rate-limit";

describe("createRateLimiter", () => {
  test("allows a burst then denies with retryAfterSec >= 1", () => {
    const limiter = createRateLimiter({
      perMinute: 60,
      burst: 3,
      now: () => 0,
    });

    expect(limiter.check("a")).toEqual({ allowed: true });
    expect(limiter.check("a")).toEqual({ allowed: true });
    expect(limiter.check("a")).toEqual({ allowed: true });

    const denied = limiter.check("a");
    expect(denied).toEqual({ allowed: false, retryAfterSec: 1 });
  });

  test("defaults allow 15 requests then deny the 16th", () => {
    const limiter = createRateLimiter();

    for (let i = 0; i < 15; i++) {
      expect(limiter.check("a")).toEqual({ allowed: true });
    }
    expect(limiter.check("a").allowed).toBe(false);
  });

  test("refills at the sustained rate over time", () => {
    let now = 0;
    const limiter = createRateLimiter({
      perMinute: 60,
      burst: 2,
      now: () => now,
    });

    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);

    now = 1;
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);

    now = 1.5;
    expect(limiter.check("a").allowed).toBe(false);

    now = 2;
    expect(limiter.check("a").allowed).toBe(true);
  });

  test("refill never exceeds the burst capacity", () => {
    let now = 0;
    const limiter = createRateLimiter({
      perMinute: 60,
      burst: 2,
      now: () => now,
    });

    expect(limiter.check("a").allowed).toBe(true);
    now = 1000;
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);
  });

  test("tracks keys independently", () => {
    const limiter = createRateLimiter({
      perMinute: 60,
      burst: 1,
      now: () => 0,
    });

    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);
    expect(limiter.check("b").allowed).toBe(true);
  });

  test("retryAfterSec rounds up the time until one token is available", () => {
    let now = 0;
    const limiter = createRateLimiter({
      perMinute: 30,
      burst: 1,
      now: () => now,
    });

    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a")).toEqual({ allowed: false, retryAfterSec: 2 });

    now = 0.5;
    expect(limiter.check("a")).toEqual({ allowed: false, retryAfterSec: 2 });

    now = 1.5;
    expect(limiter.check("a")).toEqual({ allowed: false, retryAfterSec: 1 });

    now = 2;
    expect(limiter.check("a").allowed).toBe(true);
  });

  test("pruning idle keys preserves an active key's remaining tokens", () => {
    let now = 0;
    const limiter = createRateLimiter({
      perMinute: 0.6,
      burst: 2,
      now: () => now,
    });

    // Active key: one token spent at t=0.
    expect(limiter.check("active").allowed).toBe(true);

    // Fill the key map past its prune threshold (1000 keys), all touched at t=0.
    for (let i = 0; i < 1000; i++) {
      expect(limiter.check(`idle-${i}`).allowed).toBe(true);
    }

    // t=600: active refills to full then spends one, leaving one token.
    now = 600;
    expect(limiter.check("active").allowed).toBe(true);

    // t=660: new key triggers a sweep; old idle keys (full and idle > 10 min)
    // are evicted while the active key (idle 60s) keeps its remaining token.
    now = 660;
    expect(limiter.check("new-key").allowed).toBe(true);

    // Active has 1 + 60 * 0.01 = 1.6 tokens, so only one more request passes.
    expect(limiter.check("active").allowed).toBe(true);
    expect(limiter.check("active").allowed).toBe(false);
  });
});

describe("resolveClientIp", () => {
  function contextWith(headers: Record<string, string>): Context {
    return {
      req: {
        header: (name: string) => headers[name.toLowerCase()],
      },
      env: {},
    } as unknown as Context;
  }

  test("uses the first non-empty trimmed X-Forwarded-For entry when trusted", () => {
    expect(
      resolveClientIp(
        contextWith({ "x-forwarded-for": " , 1.2.3.4 , 5.6.7.8 " }),
        true,
      ),
    ).toBe("1.2.3.4");
  });

  test("ignores X-Forwarded-For when proxy trust is off", () => {
    expect(
      resolveClientIp(contextWith({ "x-forwarded-for": "1.2.3.4" }), false),
    ).toBe("unknown");
  });

  test("falls back to a stable key when there is no socket address", () => {
    expect(resolveClientIp(contextWith({}), true)).toBe("unknown");
    expect(resolveClientIp(contextWith({}), false)).toBe("unknown");
  });
});
