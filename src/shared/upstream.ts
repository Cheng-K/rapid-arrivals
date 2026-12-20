const BASE = "https://api.data.gov.my";

// The trailing slash is mandatory: without it upstream answers 301 with an empty body.
export function realtimeUrl(category: string): string {
  return `${BASE}/gtfs-realtime/vehicle-position/prasarana/?category=${encodeURIComponent(category)}`;
}

export function staticUrl(category: string): string {
  return `${BASE}/gtfs-static/prasarana/?category=${encodeURIComponent(category)}`;
}

export class UpstreamHttpError extends Error {
  status: number;
  retryAfterSeconds: number | undefined;

  constructor(url: string, status: number, retryAfterSeconds?: number) {
    super(`${url} -> HTTP ${status}`);
    this.name = "UpstreamHttpError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function fetchUpstreamBytes(
  url: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<Uint8Array> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const signal = AbortSignal.timeout(timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, { signal });
  } catch (error) {
    if (signal.aborted) {
      throw new Error(`${url} -> timeout after ${timeoutMs}ms`, {
        cause: error,
      });
    }
    throw error;
  }

  if (!response.ok) {
    const retryAfterSeconds =
      response.status === 429
        ? parseRetryAfterSeconds(response.headers.get("Retry-After"))
        : undefined;
    throw new UpstreamHttpError(url, response.status, retryAfterSeconds);
  }

  return new Uint8Array(await response.arrayBuffer());
}

function parseRetryAfterSeconds(value: string | null): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);

  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;

  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}
