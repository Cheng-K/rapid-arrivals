// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FavouritesProvider } from "../favourites";
import type { ArrivalsResponse, Vehicle } from "../types";
import { StopDetail } from "./StopDetail";

vi.mock("../components/VehicleMap.tsx", () => ({
  VehicleMap: ({
    stop,
    vehicles,
  }: {
    stop: { id: string };
    vehicles: unknown[];
  }) => (
    <div
      data-testid="vehicle-map"
      data-stop={stop.id}
      data-count={vehicles.length}
    />
  ),
}));

const STOP_ID = "1005840";
const STOP_NAME = "STESEN BRT SETIA JAYA";
const SERVER_TIME = "2026-12-21T10:00:00.000Z";

const vehicle = (overrides: Partial<Vehicle> = {}): Vehicle => ({
  vehicleId: "V1",
  routeId: "R1",
  routeShortName: "821",
  routeColor: "21618C",
  routeTextColor: "FFFFFF",
  lat: 3.083,
  lon: 101.613,
  bearing: 90,
  reportedAt: "2026-12-21T09:59:50.000Z",
  ...overrides,
});

const arrivalsFor = (vehicles: Vehicle[]): ArrivalsResponse => ({
  stop: { id: STOP_ID, name: STOP_NAME, lat: 3.082856, lon: 101.612238 },
  serverTime: SERVER_TIME,
  arrivals: [
    {
      routeId: "R1",
      routeShortName: "821",
      routeColor: "21618C",
      routeTextColor: "FFFFFF",
      directionId: "0",
      headsign: "KL Sentral",
      provenance: "live",
      etaSec: 125,
      ageSec: 30,
      vehicleId: "V1",
    },
  ],
  vehicles,
  attribution: "Data by data.gov.my, CC BY 4.0",
});

function installFetch(body: ArrivalsResponse) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => body,
    })) as unknown as typeof fetch,
  );
}

function renderDetail() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const view = render(
    <QueryClientProvider client={client}>
      <FavouritesProvider>
        <StopDetail stopId={STOP_ID} />
      </FavouritesProvider>
    </QueryClientProvider>,
  );

  return { ...view, client };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("StopDetail manual refresh", () => {
  test("refreshes in the background without hiding existing arrivals", async () => {
    const initial = arrivalsFor([]);
    const fresh: ArrivalsResponse = {
      ...arrivalsFor([]),
      serverTime: new Date().toISOString(),
      arrivals: initial.arrivals.map((row) => ({
        ...row,
        headsign: "Fresh Sentral",
      })),
    };
    let finishRefresh!: () => void;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("?refresh=1")) {
        return new Promise((resolve) => {
          finishRefresh = () =>
            resolve({ ok: true, status: 200, json: async () => fresh });
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => initial,
      });
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: `Refresh arrivals at ${STOP_NAME}`,
      }),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/stops/${STOP_ID}/arrivals?refresh=1`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const busy = screen.getByRole("button", { name: "Refreshing arrivals" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy.querySelectorAll(".refresh-dot")).toHaveLength(3);
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(screen.getByText("821")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add STESEN BRT SETIA JAYA/ }),
    ).toBeEnabled();

    finishRefresh();
    expect(await screen.findByText("Fresh Sentral")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: `Refresh arrivals at ${STOP_NAME}`,
      }),
    ).toBeEnabled();
  });

  test("keeps old arrivals and shows the stale note when refresh fails", async () => {
    const initial = arrivalsFor([]);
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("?refresh=1")) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: async () => ({}),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => initial,
      });
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = userEvent.setup();
    renderDetail();

    await screen.findByText(STOP_NAME);
    await user.click(
      screen.getByRole("button", {
        name: `Refresh arrivals at ${STOP_NAME}`,
      }),
    );

    expect(
      await screen.findByText(
        "Could not refresh; showing last known arrivals.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: `Refresh arrivals at ${STOP_NAME}`,
      }),
    ).toBeEnabled();
  });
});

describe("StopDetail fare entry", () => {
  test("shows the quiet fare link for a fare-supported stop", async () => {
    const body = arrivalsFor([]);
    body.stop = { ...body.stop, fareSupported: true };
    installFetch(body);
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Check fare from this stop →" }),
    ).toHaveAttribute("href", `#/fare?from=${STOP_ID}`);
  });

  test("encodes the stop id in the fare link", async () => {
    const body = arrivalsFor([]);
    body.stop = { ...body.stop, id: "AG 1", fareSupported: true };
    installFetch(body);
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Check fare from this stop →" }),
    ).toHaveAttribute("href", "#/fare?from=AG%201");
  });

  test("hides the fare link for bus stops and legacy cached payloads", async () => {
    const bus = arrivalsFor([]);
    bus.stop = { ...bus.stop, fareSupported: false };
    installFetch(bus);
    const first = renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Check fare from this stop →" }),
    ).not.toBeInTheDocument();
    first.unmount();

    installFetch(arrivalsFor([]));
    renderDetail();
    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Check fare from this stop →" }),
    ).not.toBeInTheDocument();
  });
});

describe("StopDetail live bus map", () => {
  test("hides the map section when no vehicles are nearby", async () => {
    installFetch(arrivalsFor([]));
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /live buses/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });

  test("renders arrivals and hides the map for a legacy cached response", async () => {
    installFetch({
      stop: { id: STOP_ID, name: STOP_NAME },
      serverTime: SERVER_TIME,
      arrivals: arrivalsFor([]).arrivals,
      attribution: "Data by data.gov.my, CC BY 4.0",
    } as unknown as ArrivalsResponse);
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByText("821")).toBeInTheDocument();
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /live buses/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });

  test("hides the map when the stop coordinates are not finite", async () => {
    const body = arrivalsFor([vehicle()]);
    body.stop = {
      id: STOP_ID,
      name: STOP_NAME,
      lat: Number.NaN,
      lon: 101.612238,
    };
    installFetch(body);
    renderDetail();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /live buses/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });

  test("shows a collapsed trigger with the nearby count", async () => {
    installFetch(arrivalsFor([vehicle(), vehicle({ vehicleId: "V2" })]));
    renderDetail();

    const trigger = await screen.findByRole("button", {
      name: "Show live buses · 2 nearby",
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });

  test("mounts the map only after the trigger is opened", async () => {
    installFetch(arrivalsFor([vehicle()]));
    const user = userEvent.setup();
    renderDetail();

    await user.click(
      await screen.findByRole("button", {
        name: "Show live buses · 1 nearby",
      }),
    );

    const map = await screen.findByTestId("vehicle-map");
    expect(map).toHaveAttribute("data-stop", STOP_ID);
    expect(map).toHaveAttribute("data-count", "1");
    expect(
      screen.getByRole("button", { name: "Hide live buses · 1 nearby" }),
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(
      screen.getByRole("button", { name: "Hide live buses · 1 nearby" }),
    );
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });

  test("resets the open state when the vehicles section disappears", async () => {
    let hasVehicles = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const body = arrivalsFor([vehicle()]);
        if (!hasVehicles) {
          delete (body as Partial<ArrivalsResponse>).vehicles;
        }
        return { ok: true, status: 200, json: async () => body };
      }) as unknown as typeof fetch,
    );
    const user = userEvent.setup();
    const { client } = renderDetail();

    await user.click(
      await screen.findByRole("button", {
        name: "Show live buses · 1 nearby",
      }),
    );
    expect(await screen.findByTestId("vehicle-map")).toBeInTheDocument();

    hasVehicles = false;
    await client.refetchQueries({ queryKey: ["arrivals", STOP_ID] });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /live buses/i }),
      ).not.toBeInTheDocument(),
    );

    hasVehicles = true;
    await client.refetchQueries({ queryKey: ["arrivals", STOP_ID] });
    expect(
      await screen.findByRole("button", {
        name: "Show live buses · 1 nearby",
      }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("vehicle-map")).not.toBeInTheDocument();
  });
});
