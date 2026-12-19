import { expect, test, vi } from "vitest";
import {
  fetchUpstreamBytes,
  realtimeUrl,
  staticUrl,
  UpstreamHttpError,
} from "./upstream";

test("realtime feed url carries the mandatory trailing slash", () => {
  expect(realtimeUrl("rapid-bus-kl")).toBe(
    "https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-kl",
  );
});

test("static archive url carries the mandatory trailing slash", () => {
  expect(staticUrl("rapid-bus-mrtfeeder")).toBe(
    "https://api.data.gov.my/gtfs-static/prasarana/?category=rapid-bus-mrtfeeder",
  );
});

test("fetchUpstreamBytes returns the response body as bytes", async () => {
  const fetchImpl = vi.fn<typeof fetch>(
    async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
  );

  const result = await fetchUpstreamBytes("https://example.test/feed", {
    fetchImpl,
  });

  expect(result).toEqual(new Uint8Array([1, 2, 3]));
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test.each([404, 500])(
  "fetchUpstreamBytes throws UpstreamHttpError with status %i",
  async (status) => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(null, { status }),
    );

    const failure = fetchUpstreamBytes("https://example.test/feed", {
      fetchImpl,
    });

    await expect(failure).rejects.toThrow(UpstreamHttpError);
    await expect(failure).rejects.toMatchObject({
      status,
      retryAfterSeconds: undefined,
      message: `https://example.test/feed -> HTTP ${status}`,
    });
  },
);

test("429 parses an integer Retry-After into seconds", async () => {
  const fetchImpl = vi.fn<typeof fetch>(
    async () =>
      new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
  );

  await expect(
    fetchUpstreamBytes("https://example.test/feed", { fetchImpl }),
  ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
});

test("429 parses an HTTP-date Retry-After into seconds from now", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-19T00:00:00.000Z"));
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(null, {
          status: 429,
          headers: { "Retry-After": "Sat, 19 Dec 2026 00:02:00 GMT" },
        }),
    );

    await expect(
      fetchUpstreamBytes("https://example.test/feed", { fetchImpl }),
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
  } finally {
    vi.useRealTimers();
  }
});

test.each([null, "not-a-date"])(
  "429 without a usable Retry-After (%s) leaves retryAfterSeconds undefined",
  async (header) => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(null, {
          status: 429,
          headers: header === null ? undefined : { "Retry-After": header },
        }),
    );

    await expect(
      fetchUpstreamBytes("https://example.test/feed", { fetchImpl }),
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: undefined });
  },
);

test("rejects with a clear timeout error promptly when upstream hangs", async () => {
  const fetchImpl: typeof fetch = (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      signal?.addEventListener("abort", () =>
        reject(signal.reason ?? new Error("aborted")),
      );
    });

  const started = Date.now();

  await expect(
    fetchUpstreamBytes("https://example.test/feed", {
      fetchImpl,
      timeoutMs: 20,
    }),
  ).rejects.toMatchObject({
    message: "https://example.test/feed -> timeout after 20ms",
    cause: expect.objectContaining({ name: "TimeoutError" }),
  });
  expect(Date.now() - started).toBeLessThan(1000);
});
