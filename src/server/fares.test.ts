import { describe, expect, test, vi } from "vitest";
import { createFareService, FareServiceError } from "./fares";

const upstreamBody = {
  fares: {
    adult: "4.00",
    cash: "4.00",
    cashless: "3.50",
    consession: "1.90",
    fare: "4.00",
  },
};

describe("createFareService", () => {
  test("calls the https fare endpoint with agency and ids and normalises concession", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(upstreamBody), { status: 200 }),
    );
    const service = createFareService({ fetchImpl });

    const fares = await service.fares("KG16", "BRT1");

    expect(fares).toEqual({
      adult: "4.00",
      cash: "4.00",
      cashless: "3.50",
      concession: "1.90",
      fare: "4.00",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      "https://jp-web.myrapid.com.my/endpoint/geoservice/fares?agency=rapidkl&from=KG16&to=BRT1",
    );
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  test("rejects non-2xx responses with a typed fare error", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("Bad Gateway", { status: 502 }),
    );
    const service = createFareService({ fetchImpl });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
    await expect(service.fares("KG16", "BRT1")).rejects.toThrow(/502/);
  });

  test("rejects malformed JSON with a typed fare error", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("not json", { status: 200 }),
    );
    const service = createFareService({ fetchImpl });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
  });

  test("rejects a response with a missing fare field", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            fares: {
              adult: "4.00",
              cash: "4.00",
              cashless: "3.50",
              fare: "4.00",
            },
          }),
          { status: 200 },
        ),
    );
    const service = createFareService({ fetchImpl });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
  });

  test("rejects a response whose fare fields are not strings", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            fares: {
              adult: 4,
              cash: "4.00",
              cashless: "3.50",
              consession: "1.90",
              fare: "4.00",
            },
          }),
          { status: 200 },
        ),
    );
    const service = createFareService({ fetchImpl });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
  });

  test("rejects and aborts when the upstream request times out", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(init.signal?.reason);
          });
        }),
    );
    const service = createFareService({ fetchImpl, timeoutMs: 10 });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
    await expect(service.fares("KG16", "BRT1")).rejects.toThrow(/timeout/i);
  });

  test("wraps transport failures in a typed fare error", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new Error("network down");
    });
    const service = createFareService({ fetchImpl });

    await expect(service.fares("KG16", "BRT1")).rejects.toBeInstanceOf(
      FareServiceError,
    );
  });
});
