const BASE = "https://api.data.gov.my";

// The trailing slash is mandatory: without it upstream answers 301 with an empty body.
export function realtimeUrl(category: string): string {
  return `${BASE}/gtfs-realtime/vehicle-position/prasarana/?category=${encodeURIComponent(category)}`;
}

export function staticUrl(category: string): string {
  return `${BASE}/gtfs-static/prasarana/?category=${encodeURIComponent(category)}`;
}
