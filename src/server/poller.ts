import {
  decodeFeed,
  encodeFeeds,
  type VehicleReport,
} from "../shared/realtime/avl.ts";
import {
  sanitiseReports,
  type DropCounts,
} from "../shared/realtime/sanitise.ts";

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
}

export interface PollerDeps {
  feeds: FeedConfig[];
  fetchFeed: (url: string) => Promise<Uint8Array>;
  now: () => number;
  gate: { isActive: () => boolean };
  governor: { tryTake: () => boolean };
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
    status: {
      name: feed.name,
      lastPollAt: null,
      lastSuccessAt: null,
      lastError: null,
      entities: 0,
      accepted: 0,
      dropped: emptyDrops(),
      stale: false,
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
        if (!deps.governor.tryTake()) {
          // Never issue a request expected to 429; keep serving the cache.
          summary.governorSkips += 1;
          state.status.stale = true;
          continue;
        }

        const polledAt = deps.now();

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
          state.status = {
            name: state.feed.name,
            lastPollAt: polledAt,
            lastSuccessAt: polledAt,
            lastError: null,
            entities: decoded.reports.length,
            accepted: reports.length,
            dropped,
            stale: false,
          };
        } catch (error) {
          // One feed failing must not remove the other's vehicles.
          state.status = {
            ...state.status,
            lastPollAt: polledAt,
            lastError: error instanceof Error ? error.message : String(error),
            stale: true,
          };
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
