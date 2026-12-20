export interface ActivityGate {
  record(): void;
  isActive(): boolean;
}

/**
 * Keyed on client `/api/*` hits only. TransitClock polls `/avl` continuously,
 * so gating on any inbound request would keep the upstream poller awake forever.
 */
export function createActivityGate(
  now: () => number,
  idleSeconds = 300,
): ActivityGate {
  let lastActivity = Number.NEGATIVE_INFINITY;

  return {
    record() {
      lastActivity = now();
    },
    isActive() {
      return now() - lastActivity <= idleSeconds;
    },
  };
}
