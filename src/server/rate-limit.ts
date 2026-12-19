import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

export type RateLimitResult =
  { allowed: true } | { allowed: false; retryAfterSec: number };

export interface RateLimiter {
  check(key: string): RateLimitResult;
}

interface Bucket {
  tokens: number;
  lastRefill: number;
}

// shortcut: idle buckets are swept at most once a minute above 1000 keys, so a
// unique-IP flood can still grow the map; add a hard cap if that becomes real.
const IDLE_PRUNE_SEC = 10 * 60;
const PRUNE_INTERVAL_SEC = 60;
const PRUNE_THRESHOLD = 1000;

export function createRateLimiter(options?: {
  perMinute?: number;
  burst?: number;
  now?: () => number;
}): RateLimiter {
  const perMinute = options?.perMinute ?? 60;
  const capacity = options?.burst ?? 15;
  const now = options?.now ?? (() => Date.now() / 1000);
  const refillPerSecond = perMinute / 60;
  const buckets = new Map<string, Bucket>();
  let lastPrunedAt = now();

  function refill(bucket: Bucket, current: number): void {
    const elapsed = Math.max(0, current - bucket.lastRefill);
    bucket.tokens = Math.min(
      capacity,
      bucket.tokens + elapsed * refillPerSecond,
    );
    bucket.lastRefill = current;
  }

  function pruneIdle(current: number): void {
    for (const [key, bucket] of buckets) {
      const idle = current - bucket.lastRefill;
      if (idle <= IDLE_PRUNE_SEC) continue;

      // Only drop a bucket that would have refilled to full anyway.
      if (bucket.tokens + idle * refillPerSecond >= capacity) {
        buckets.delete(key);
      }
    }
  }

  return {
    check(key: string): RateLimitResult {
      const current = now();

      if (
        buckets.size >= PRUNE_THRESHOLD &&
        current - lastPrunedAt >= PRUNE_INTERVAL_SEC
      ) {
        lastPrunedAt = current;
        pruneIdle(current);
      }

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { tokens: capacity, lastRefill: current };
        buckets.set(key, bucket);
      }
      refill(bucket, current);

      if (bucket.tokens < 1) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((1 - bucket.tokens) / refillPerSecond),
        );
        return { allowed: false, retryAfterSec };
      }

      bucket.tokens -= 1;
      return { allowed: true };
    },
  };
}

export function resolveClientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for");
    if (forwarded) {
      const first = forwarded
        .split(",")
        .map((entry) => entry.trim())
        .find((entry) => entry.length > 0);
      if (first) return first;
    }
  }

  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}
