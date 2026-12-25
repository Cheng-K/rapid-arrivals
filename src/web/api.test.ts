import { afterEach, describe, expect, test, vi } from "vitest";
import {
  ARRIVALS_CACHE_NAME,
  ARRIVALS_REFRESH_TIMEOUT_MS,
  fetchArrivalsFresh,
  fetchFare,
  fetchFareStops,
  RefreshTimeoutError,
} from "./api";
import type { ArrivalsResponse, FareResponse } from "./types";

const body: ArrivalsResponse = {
  stop: { id: "KG16", name: "PASAR SENI", lat: 3.14, lon: 101.69 },
  serverTime: "2026-12-25T10:00:00.000Z",
  arrivals: [],
  vehicles: [],
  attribution: "Data by data.gov.my, CC BY 4.0",
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fare api", () => {
  test("fetchFare requests both stops with encoded params", async () => {
    const body: FareResponse = {
      fares: {
        adult: "4.00",
        cash: "4.00",
        cashless: "3.50",
        concession: "1.90",
        fare: "4.00",
      },
    };
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(fetchFare("AG 1", "MR1", signal)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith("/api/fares?from=AG%201&to=MR1", {
      signal,
    });
  });

  test("fetchFareStops requests the fare stop search", async () => {
    const body = { stops: [] };
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(fetchFareStops("kl sentral", signal)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith("/api/fares/stops?q=kl%20sentral", {
      signal,
    });
  });
});

describe("fetchArrivalsFresh", () => {
  test("bypasses the cached URL and updates the arrivals cache", async () => {
    const put = vi.fn(async () => undefined);
    const open = vi.fn(async () => ({ put }));
    vi.stubGlobal("caches", { open });
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchArrivalsFresh(
      "KG16",
      new AbortController().signal,
    );

    expect(result).toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/stops/KG16/arrivals?refresh=1",
      expect.objectContaining({
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(open).toHaveBeenCalledWith(ARRIVALS_CACHE_NAME);
    expect(put).toHaveBeenCalledTimes(1);
    const [key, response] = put.mock.calls[0] as unknown as [string, Response];
    expect(key).toBe("/api/stops/KG16/arrivals");
    expect(await response.json()).toEqual(body);
  });

  test("still returns fresh data when the cache write fails", async () => {
    vi.stubGlobal("caches", {
      open: vi.fn(async () => {
        throw new Error("cache unavailable");
      }),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    await expect(fetchArrivalsFresh("KG16")).resolves.toEqual(body);
  });

  test("keeps waiting through 45 s and times out at 90 s", async () => {
    expect(ARRIVALS_REFRESH_TIMEOUT_MS).toBe(90_000);
    vi.useFakeTimers();
    let aborted = false;
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pending = fetchArrivalsFresh("KG16");
    let settled = false;
    void pending.catch(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(aborted).toBe(false);
    expect(settled).toBe(false);

    const expectation =
      expect(pending).rejects.toBeInstanceOf(RefreshTimeoutError);
    await vi.advanceTimersByTimeAsync(45_000);
    await expectation;

    expect(aborted).toBe(true);
  });
});
