export interface Governor {
  tryTake(): boolean;
}

/**
 * Process-wide token bucket. 3.5/min sits below the measured 4/min ceiling so a
 * skipped tick is always preferable to a request that would 429.
 */
export function createGovernor(perMinute: number, now: () => number): Governor {
  const capacity = perMinute;
  const refillPerSecond = perMinute / 60;

  let tokens = capacity;
  let lastRefill = now();

  return {
    tryTake() {
      const current = now();
      tokens = Math.min(
        capacity,
        tokens + Math.max(0, current - lastRefill) * refillPerSecond,
      );
      lastRefill = current;

      if (tokens < 1) return false;

      tokens -= 1;
      return true;
    },
  };
}
