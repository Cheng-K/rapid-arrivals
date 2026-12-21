import type {
  ArrivalsResponse,
  RouteDetailResponse,
  RouteMode,
  RoutesResponse,
  SearchResponse,
} from "./types.ts";

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);

  return (await response.json()) as T;
}

export function fetchArrivals(
  stopId: string,
  signal?: AbortSignal,
): Promise<ArrivalsResponse> {
  return getJson(
    `/api/stops/${encodeURIComponent(stopId)}/arrivals`,
    signal,
  );
}

export function fetchStopSearch(
  query: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return getJson(`/api/stops?q=${encodeURIComponent(query)}`, signal);
}

export function fetchRoutes(
  params: { q?: string; mode?: RouteMode } = {},
  signal?: AbortSignal,
): Promise<RoutesResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.mode) search.set("mode", params.mode);
  const query = search.toString();

  return getJson(`/api/routes${query ? `?${query}` : ""}`, signal);
}

export function fetchRouteDetail(
  id: string,
  signal?: AbortSignal,
): Promise<RouteDetailResponse> {
  return getJson(`/api/routes/${encodeURIComponent(id)}`, signal);
}
