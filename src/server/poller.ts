import {
  decodeFeed,
  encodeFeeds,
  type VehicleReport,
} from "../shared/realtime/avl.ts";
import {
  sanitiseReports,
  type DropCounts,
} from "../shared/realtime/sanitise.ts";
import type { Logger } from "./log.ts";

export interface FeedConfig {
  name: string;
  url: string;
}

export interface FeedStatus {
  name: string;
  lastPollAt: number | null;
  lastSuccessAt: number | null;
  lastError: string | null;
  entities: number;
  accepted: number;
  dropped: DropCounts;
  stale: boolean;
  rateLimited: number;
  backoffUntil: number | null;
}

export interface PollerDeps {
  feeds: FeedConfig[];
  fetchFeed: (url: string) => Promise<Uint8Array>;
  now: () => number;
  gate: { isActive: () => boolean };
  governor: { tryTake: () => boolean };
  logger?: Logger;
}

export interface Poller {
  pollOnce: () => Promise<void>;
  avl: () => Uint8Array;
  feeds: () => FeedStatus[];
  summary: () => { gateSkips: number; governorSkips: number };
  vehicleAge: (vehicleId: string, at: number) => number | null;
}

const emptyDrops = (): DropCounts => ({
  stale: 0,
  future: 0,
  malformed: 0,
  offMap: 0,
  duplicateTrip: 0,
});

export function createPoller(deps: PollerDeps): Poller {
  const states = deps.feeds.map((feed) => ({
    feed,
    headerTimestamp: null as number | null,
    reports: [] as VehicleReport[],
    consecutive429: 0,
    status: {
      name: feed.name,
      lastPollAt: null,
      lastSuccessAt: null,
      lastError: null,
      entities: 0,
      accepted: 0,
      dropped: emptyDrops(),
      stale: false,
      rateLimited: 0,
      backoffUntil: null,
    } as FeedStatus,
  }));
  const summary = { gateSkips: 0, governorSkips: 0 };

  return {
    async pollOnce() {
      if (!deps.gate.isActive()) {
        summary.gateSkips += 1;
        return;
      }

      for (const state of states) {
        const polledAt = deps.now();
        if (state.status.backoffUntil !== null) {
          if (polledAt < state.status.backoffUntil) continue;
          state.status = { ...state.status, backoffUntil: null };
        }
        if (!deps.governor.tryTake()) {
          // Never issue a request expected to 429; keep serving the cache.
          summary.governorSkips += 1;
          state.status.stale = true;
          deps.logger?.warn("feed poll skipped", {
            feed: state.feed.name,
            reason: "governor",
          });
          continue;
        }

        try {
          const decoded = decodeFeed(
            state.feed.name,
            await deps.fetchFeed(state.feed.url),
          );
          const { reports, dropped } = sanitiseReports(
            decoded.reports,
            polledAt,
          );

          state.reports = reports;
          state.headerTimestamp = decoded.headerTimestamp;
          state.consecutive429 = 0;
          state.status = {
            name: state.feed.name,
            lastPollAt: polledAt,
            lastSuccessAt: polledAt,
            lastError: null,
            entities: decoded.reports.length,
            accepted: reports.length,
            dropped,
            stale: false,
            rateLimited: state.status.rateLimited,
            backoffUntil: null,
          };
          deps.logger?.info("feed polled", {
            feed: state.feed.name,
            entities: decoded.reports.length,
            accepted: reports.length,
            dropped,
          });
        } catch (error) {
          // One feed failing must not remove the other's vehicles.
          const message =
            error instanceof Error ? error.message : String(error);
          const errorStatus = (error as { status?: unknown } | null)?.status;

          if (errorStatus === 429) {
            state.consecutive429 += 1;
            const retryAfter = (error as { retryAfterSeconds?: unknown })
              .retryAfterSeconds;
            const backoffSec =
              typeof retryAfter === "number"
                ? retryAfter
                : Math.min(60 * 2 ** (state.consecutive429 - 1), 300);

            state.status = {
              ...state.status,
              lastPollAt: polledAt,
              lastError: message,
              stale: true,
              rateLimited: state.status.rateLimited + 1,
              backoffUntil: polledAt + backoffSec,
            };
            deps.logger?.warn("feed poll failed", {
              feed: state.feed.name,
              error: message,
              stale: true,
              rateLimited: state.status.rateLimited,
              backoffSec,
            });
            continue;
          }

          state.status = {
            ...state.status,
            lastPollAt: polledAt,
            lastError: message,
            stale: true,
          };
          deps.logger?.warn("feed poll failed", {
            feed: state.feed.name,
            error: message,
            stale: true,
          });
        }
      }
    },

    avl() {
      return encodeFeeds(
        states.map((state) => ({
          feed: state.feed.name,
          headerTimestamp: state.headerTimestamp,
          reports: state.reports,
        })),
      );
    },

    feeds() {
      return states.map((state) => state.status);
    },

    summary() {
      return summary;
    },

    vehicleAge(vehicleId, at) {
      for (const state of states) {
        const report = state.reports.find(
          (candidate) => candidate.vehicleId === vehicleId,
        );
        if (report?.timestamp != null) return at - report.timestamp;
      }

      return null;
    },
  };
}
