import type {
  ArrivalsResponse,
  FareResponse,
  RouteDetailResponse,
  RouteMode,
  RoutesResponse,
  SearchResponse,
} from "./types.ts";

export const ARRIVALS_REFRESH_TIMEOUT_MS = 90_000;
export const ARRIVALS_CACHE_NAME = "arrivals-v2";

export class RefreshTimeoutError extends Error {
  constructor() {
    super("Arrivals refresh timed out");
    this.name = "RefreshTimeoutError";
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);

  return (await response.json()) as T;
}

function arrivalsUrl(stopId: string): string {
  return `/api/stops/${encodeURIComponent(stopId)}/arrivals`;
}

export function fetchArrivals(
  stopId: string,
  signal?: AbortSignal,
): Promise<ArrivalsResponse> {
  return getJson(arrivalsUrl(stopId), signal);
}

export async function fetchArrivalsFresh(
  stopId: string,
  signal?: AbortSignal,
  timeoutMs = ARRIVALS_REFRESH_TIMEOUT_MS,
): Promise<ArrivalsResponse> {
  const canonical = arrivalsUrl(stopId);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  if (signal?.aborted) controller.abort();

  try {
    // The query suffix escapes the Workbox SWR route anchored at /arrivals$.
    const response = await fetch(`${canonical}?refresh=1`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok)
      throw new Error(`${canonical} -> HTTP ${response.status}`);

    const data = (await response.json()) as ArrivalsResponse;
    await updateArrivalsCache(canonical, data);

    return data;
  } catch (error) {
    if (timedOut) throw new RefreshTimeoutError();

    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function updateArrivalsCache(
  url: string,
  data: ArrivalsResponse,
): Promise<void> {
  if (typeof caches === "undefined") return;

  try {
    const cache = await caches.open(ARRIVALS_CACHE_NAME);
    await cache.put(
      url,
      new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/json" },
      }),
    );
  } catch {
    // Cache refresh is best-effort; the fresh response still serves the UI.
  }
}

export function fetchStopSearch(
  query: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return getJson(`/api/stops?q=${encodeURIComponent(query)}`, signal);
}

export function fetchNearStops(
  lat: number,
  lon: number,
  kind: "rail" | "bus",
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const search = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    kind,
    limit: "1",
  });

  return getJson(`/api/stops?${search}`, signal);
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

export function fetchFare(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<FareResponse> {
  return getJson(
    `/api/fares?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    signal,
  );
}

export function fetchFareStops(
  query: string,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return getJson(`/api/fares/stops?q=${encodeURIComponent(query)}`, signal);
}
