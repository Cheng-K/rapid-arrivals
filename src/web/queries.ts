import { queryOptions, useQuery } from "@tanstack/react-query";
import {
  fetchArrivals,
  fetchRouteDetail,
  fetchRoutes,
  fetchStopSearch,
} from "./api.ts";
import { useSecondsSince } from "./hooks.ts";
import type { RouteMode } from "./types.ts";

export const ARRIVALS_REFETCH_MS = 30_000;
export const SEARCH_DEBOUNCE_MS = 250;

export function arrivalsQueryOptions(stopId: string) {
  return queryOptions({
    queryKey: ["arrivals", stopId],
    queryFn: ({ signal }) => fetchArrivals(stopId, signal),
    refetchInterval: () =>
      document.visibilityState === "hidden" ? false : ARRIVALS_REFETCH_MS,
    refetchIntervalInBackground: false,
  });
}

export function searchQueryOptions(query: string) {
  return queryOptions({
    queryKey: ["stops", "search", query],
    queryFn: ({ signal }) => fetchStopSearch(query, signal),
    enabled: query.length > 0,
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
