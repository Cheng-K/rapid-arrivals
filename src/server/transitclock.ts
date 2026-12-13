import type { LivePrediction, TransitClockSource } from "./adapter.ts";

export interface TransitClockOptions {
  baseUrl: string;
  apiKey: string;
  agencyId?: string;
  fetchImpl?: typeof fetch;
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
): TransitClockSource {
  const { baseUrl, apiKey, agencyId = "1", fetchImpl = fetch } = options;

  return {
    async predictions(stopId: string): Promise<LivePrediction[]> {
      const url =
        `${baseUrl.replace(/\/$/, "")}/api/v1/key/${apiKey}` +
        `/agency/${agencyId}/command/predictions` +
        `?s=${encodeURIComponent(stopId)}&numPreds=6`;

      const response = await fetchImpl(url);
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
    },
  };
}
