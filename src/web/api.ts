import type { ArrivalsResponse, SearchResponse } from "./types.ts";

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
