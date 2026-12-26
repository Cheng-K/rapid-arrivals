import {
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  ARRIVALS_REFRESH_TIMEOUT_MS,
  fetchArrivals,
  fetchArrivalsFresh,
  RefreshTimeoutError,
  fetchFare,
  fetchFareStops,
  fetchNearStops,
  fetchRouteDetail,
  fetchRoutes,
  fetchStopSearch,
} from "./api.ts";
import { useSecondsSince } from "./hooks.ts";
import type { RouteMode } from "./types.ts";

export const ARRIVALS_REFETCH_MS = 30_000;
export const SEARCH_DEBOUNCE_MS = 250;

const forcedRefreshes = new Map<string, { deadline: number }>();

export function arrivalsQueryOptions(stopId: string) {
  return queryOptions({
    queryKey: ["arrivals", stopId],
    queryFn: ({ signal }) => {
      const refresh = forcedRefreshes.get(stopId);
      if (refresh) {
        const remainingMs = refresh.deadline - Date.now();
        if (remainingMs <= 0) return Promise.reject(new RefreshTimeoutError());

        return fetchArrivalsFresh(stopId, signal, remainingMs);
      }

      return fetchArrivals(stopId, signal);
    },
    refetchInterval: () =>
      document.visibilityState === "hidden" ? false : ARRIVALS_REFETCH_MS,
    refetchIntervalInBackground: false,
  });
}

export async function refreshArrivals(
  queryClient: QueryClient,
  stopIds: string[],
): Promise<void> {
  const deadline = Date.now() + ARRIVALS_REFRESH_TIMEOUT_MS;
  for (const stopId of stopIds) forcedRefreshes.set(stopId, { deadline });

  try {
    await Promise.all(
      stopIds.map((stopId) =>
        queryClient.refetchQueries({
          queryKey: ["arrivals", stopId],
          exact: true,
        }),
      ),
    );
  } finally {
    for (const stopId of stopIds) forcedRefreshes.delete(stopId);
  }
}

export function useRefreshArrivals(stopIds: string[]) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const refresh = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      await refreshArrivals(queryClient, stopIds);
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  };

  return { refreshing, refresh };
}

export function searchQueryOptions(query: string) {
  return queryOptions({
    queryKey: ["stops", "search", query],
    queryFn: ({ signal }) => fetchStopSearch(query, signal),
    enabled: query.length > 0,
    staleTime: 5 * 60_000,
  });
}

export function nearStopsQueryOptions(
  lat: number,
  lon: number,
  kind: "rail" | "bus",
) {
  return queryOptions({
    queryKey: ["stops", "near", lat, lon, kind],
    queryFn: ({ signal }) => fetchNearStops(lat, lon, kind, signal),
    staleTime: 5 * 60_000,
  });
}

export function routesQueryOptions(q: string, mode: RouteMode | undefined) {
  return queryOptions({
    queryKey: ["routes", { q, mode }],
    queryFn: ({ signal }) => fetchRoutes({ q, mode }, signal),
    staleTime: 5 * 60_000,
  });
}

export function routeDetailQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["route", id],
    queryFn: ({ signal }) => fetchRouteDetail(id, signal),
    staleTime: 5 * 60_000,
  });
}

export function fareQueryOptions(from: string, to: string) {
  return queryOptions({
    queryKey: ["fare", from, to],
    queryFn: ({ signal }) => fetchFare(from, to, signal),
    enabled: from.length > 0 && to.length > 0 && from !== to,
  });
}

export function fareStopsQueryOptions(query: string) {
  return queryOptions({
    queryKey: ["stops", "fare", query],
    queryFn: ({ signal }) => fetchFareStops(query, signal),
    enabled: query.length > 0,
    staleTime: 5 * 60_000,
  });
}

export function useArrivals(stopId: string) {
  const query = useQuery(arrivalsQueryOptions(stopId));
  const serverTimeMs = query.data ? Date.parse(query.data.serverTime) : null;
  const elapsedSec = useSecondsSince(
    serverTimeMs !== null && Number.isFinite(serverTimeMs)
      ? serverTimeMs
      : null,
  );

  return { query, elapsedSec };
}
