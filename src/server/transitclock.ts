import type { LivePrediction, TransitClockSource } from "./adapter.ts";
import type { Logger } from "./log.ts";

export interface TransitClockOptions {
  baseUrl: string;
  apiKey: string;
  agencyId?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  failureThreshold?: number;
  cooldownSec?: number;
  now?: () => number;
  logger?: Logger;
}

export interface TransitClockStatus {
  configured: boolean;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastError: string | null;
  consecutiveFailures: number;
  circuitOpenUntil: number | null;
}

export interface TransitClockClient extends TransitClockSource {
  status(): TransitClockStatus;
}

export function unconfiguredTransitClockStatus(): TransitClockStatus {
  return {
    configured: false,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
    consecutiveFailures: 0,
    circuitOpenUntil: null,
  };
}

interface PredictionBody {
  predictions?: {
    routeId?: string;
    routeShortName?: string;
    routeName?: string;
    dest?: {
      dir?: string;
      headsign?: string;
      pred?: {
        time?: number;
        vehicle?: string;
      }[];
    }[];
  }[];
}

/**
 * The real path needs the key and agency segments; `format=human` is not
 * usable because this build registers no text/plain writer (it 500s).
 */
export function createTransitClockClient(
  options: TransitClockOptions,
): TransitClockClient {
  const {
    baseUrl,
    apiKey,
    agencyId = "1",
    fetchImpl = fetch,
    timeoutMs = 2000,
    failureThreshold = 3,
    cooldownSec = 30,
    now = () => Math.floor(Date.now() / 1000),
    logger,
  } = options;

  let lastSuccessAt: number | null = null;
  let lastFailureAt: number | null = null;
  let lastError: string | null = null;
  let consecutiveFailures = 0;
  let circuitOpenUntil: number | null = null;

  return {
    async predictions(stopId: string): Promise<LivePrediction[]> {
      if (circuitOpenUntil !== null && now() < circuitOpenUntil) {
        throw new Error("transitclock circuit open");
      }

      const url =
        `${baseUrl.replace(/\/$/, "")}/api/v1/key/${apiKey}` +
        `/agency/${agencyId}/command/predictions` +
        `?s=${encodeURIComponent(stopId)}&numPreds=6`;

      try {
        const rows = await fetchPredictionRows(url, fetchImpl, timeoutMs);

        lastSuccessAt = now();
        lastError = null;
        consecutiveFailures = 0;
        circuitOpenUntil = null;

        return rows;
      } catch (cause) {
        const error = toFailure(cause, timeoutMs);

        consecutiveFailures += 1;
        lastError = error.message;
        const failedAt = now();
        lastFailureAt = failedAt;
        if (consecutiveFailures >= failureThreshold) {
          circuitOpenUntil = failedAt + cooldownSec;
        }

        logger?.warn("transitclock prediction failed", {
          error: error.message,
          consecutiveFailures,
          circuitOpenUntil,
        });

        throw error;
      }
    },

    status(): TransitClockStatus {
      return {
        configured: true,
        lastSuccessAt,
        lastFailureAt,
        lastError,
        consecutiveFailures,
        circuitOpenUntil,
      };
    },
  };
}

async function fetchPredictionRows(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<LivePrediction[]> {
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`transitclock predictions -> HTTP ${response.status}`);
  }

  const body = (await response.json()) as PredictionBody;
  const rows: LivePrediction[] = [];

  for (const prediction of body.predictions ?? []) {
    for (const dest of prediction.dest ?? []) {
      for (const entry of dest.pred ?? []) {
        if (typeof entry.time !== "number") continue;

        rows.push({
          routeId: prediction.routeId ?? "",
          routeShortName: prediction.routeShortName ?? "",
          directionId: dest.dir ?? "",
          headsign: dest.headsign ?? prediction.routeName ?? "",
          time: entry.time,
          vehicleId: entry.vehicle ?? "",
        });
      }
    }
  }

  return rows;
}

function toFailure(cause: unknown, timeoutMs: number): Error {
  if (
    cause instanceof Error &&
    (cause.name === "TimeoutError" || cause.name === "AbortError")
  ) {
    return new Error(
      `transitclock predictions -> timeout after ${timeoutMs}ms`,
      { cause },
    );
  }

  return cause instanceof Error ? cause : new Error(String(cause));
}
