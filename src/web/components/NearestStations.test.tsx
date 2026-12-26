// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FavouritesProvider } from "../favourites";
import type { ArrivalsResponse, Stop } from "../types";
import { NearestStations } from "./NearestStations";

const COLLAPSED_KEY = "rapid-arrivals:nearest-collapsed";

const stop = (id: string, name: string, distanceM: number): Stop => ({
  id,
  name,
  code: "",
  desc: "",
  lat: 3.1,
  lon: 101.6,
  distanceM,
  routes: [],
});

const arrivalsFor = (id: string, name: string): ArrivalsResponse => ({
  stop: { id, name, lat: 3.1, lon: 101.6 },
  serverTime: new Date().toISOString(),
  arrivals: [],
  vehicles: [],
  attribution: "Data by data.gov.my, CC BY 4.0",
});

const ok = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const fail = () =>
  ({ ok: false, status: 503, json: async () => ({}) }) as unknown as Response;

type GeoSuccess = PositionCallback;
type GeoError = PositionErrorCallback;

interface StubOptions {
  permission?: PermissionState;
  noPermissions?: boolean;
  noGeolocation?: boolean;
  geo?: (
    success: GeoSuccess,
    error: GeoError,
    options?: PositionOptions,
  ) => void;
}

function installGeo(options: StubOptions = {}) {
  const getCurrentPosition = vi.fn(
    options.geo ??
      ((success) =>
        success({
          coords: { latitude: 3.1, longitude: 101.6 },
          timestamp: Date.now(),
        } as GeolocationPosition)),
  );
  const query = vi.fn(async () => ({ state: options.permission ?? "granted" }));
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: options.noPermissions ? undefined : { query },
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: options.noGeolocation ? undefined : { getCurrentPosition },
  });
  return { getCurrentPosition, query };
}

function installFetch(handler: (url: string, attempt: number) => Response) {
  const attempts = new Map<string, number>();
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const attempt = (attempts.get(url) ?? 0) + 1;
    attempts.set(url, attempt);
    return handler(url, attempt);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function standardFetch(opts: {
  rail?: Stop;
  bus?: Stop;
  failRail?: boolean;
  failBus?: boolean;
} = {}) {
  const names = new Map(
    [opts.bus, opts.rail]
      .filter(Boolean)
      .map((stop) => [stop!.id, stop!.name]),
  );
  return installFetch((url) => {
    if (url.includes("/api/stops/") && url.includes("/arrivals")) {
      const id = decodeURIComponent(
        url.match(/\/api\/stops\/([^/]+)\/arrivals/)?.[1] ?? "",
      );
      return ok(arrivalsFor(id, names.get(id) ?? id));
    }
    if (url.includes("kind=rail")) {
      return opts.failRail ? fail() : ok({ stops: opts.rail ? [opts.rail] : [] });
    }
    if (url.includes("kind=bus")) {
      return opts.failBus ? fail() : ok({ stops: opts.bus ? [opts.bus] : [] });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
}

async function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <FavouritesProvider>
        <NearestStations />
      </FavouritesProvider>
    </QueryClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });

  return view;
}

beforeEach(() => localStorage.clear());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NearestStations geolocation", () => {
  test("auto-locates on mount when permission is already granted", async () => {
    const { getCurrentPosition } = installGeo();
    const fetchMock = standardFetch();

    await renderSection();

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.map(([input]) => String(input)),
      ).toEqual(
        expect.arrayContaining([
          "/api/stops?lat=3.1&lon=101.6&kind=rail&limit=1",
          "/api/stops?lat=3.1&lon=101.6&kind=bus&limit=1",
        ]),
      ),
    );
  });

  test("does not auto-locate when permission is prompt", async () => {
    const { getCurrentPosition } = installGeo({ permission: "prompt" });
    standardFetch();

    await renderSection();

    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(
      screen.getByText("Tap the location button to find stops near you"),
    ).toBeInTheDocument();
  });

  test("does not auto-locate when permission is denied", async () => {
    const { getCurrentPosition } = installGeo({ permission: "denied" });
    standardFetch();

    await renderSection();

    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/Location permission is blocked/),
    ).toBeInTheDocument();
  });

  test("denied geolocation shows a gray dot and permission guidance on tap", async () => {
    installGeo({
      permission: "prompt",
      geo: (_success, error) =>
        error({ code: 1, message: "denied" } as GeolocationPositionError),
    });
    standardFetch();
    const user = userEvent.setup();

    await renderSection();
    await user.click(
      screen.getByRole("button", { name: "Find nearest stops" }),
    );

    expect(
      await screen.findByText(/Location permission is blocked/),
    ).toBeInTheDocument();
    expect(screen.getByText("Location stale")).toBeInTheDocument();
  });

  test("timeout shows a gray dot and a quiet hint", async () => {
    installGeo({
      permission: "prompt",
      geo: (_success, error) =>
        error({ code: 3, message: "timeout" } as GeolocationPositionError),
    });
    standardFetch();
    const user = userEvent.setup();

    await renderSection();
    await user.click(
      screen.getByRole("button", { name: "Find nearest stops" }),
    );

    expect(
      await screen.findByText("Could not get your location. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByText("Location stale")).toBeInTheDocument();
  });

  test("unavailable geolocation disables the GPS button and shows a hint", async () => {
    installGeo({ noGeolocation: true });
    standardFetch();

    await renderSection();

    expect(screen.getByRole("button", { name: "Find nearest stops" })).toBeDisabled();
    expect(
      screen.getByText("Location is unavailable in this browser."),
    ).toBeInTheDocument();
  });

  test("keyboard tap locates, shows busy state, then shows a green fix", async () => {
    let finishLocate!: (position: GeolocationPosition) => void;
    const { getCurrentPosition } = installGeo({
      permission: "prompt",
      geo: (success) => {
        finishLocate = success;
      },
    });
    standardFetch();
    const user = userEvent.setup();

    await renderSection();
    await user.click(
      screen.getByRole("button", { name: "Find nearest stops" }),
    );

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Finding your location" })).toBeDisabled();
    expect(screen.getByText("Location stale")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Finding your location" }),
    );
    act(() => {
      finishLocate({
        coords: { latitude: 3.1, longitude: 101.6 },
        timestamp: Date.now(),
      } as GeolocationPosition);
    });

    expect(
      await screen.findByText("Location current"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Finding your location" }),
    ).not.toBeInTheDocument();
  });
});

describe("NearestStations results", () => {
  test("renders rail before bus even when bus is closer", async () => {
    installGeo();
    const fetchMock = standardFetch({
      rail: stop("RAIL1", "RAIL STOP", 900),
      bus: stop("BUS1", "BUS STOP", 120),
    });

    await renderSection();

    expect(await screen.findByText("RAIL STOP")).toBeInTheDocument();
    const names = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(names.indexOf("RAIL STOP")).toBeLessThan(names.indexOf("BUS STOP"));
    expect(screen.getByText("120 m away")).toBeInTheDocument();
    expect(screen.getByText("900 m away")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.map(([input]) => String(input)),
    ).toEqual(
      expect.arrayContaining([
        "/api/stops?lat=3.1&lon=101.6&kind=rail&limit=1",
        "/api/stops?lat=3.1&lon=101.6&kind=bus&limit=1",
      ]),
    );
  });

  test("dedupes by stop id with rail winning", async () => {
    installGeo();
    standardFetch({
      rail: stop("SAME", "RAIL STOP", 800),
      bus: stop("SAME", "BUS STOP", 100),
    });

    await renderSection();

    expect(await screen.findByText("RAIL STOP")).toBeInTheDocument();
    expect(screen.queryByText("BUS STOP")).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "RAIL STOP" }),
    ).toHaveLength(1);
  });

  test("a failed refresh keeps old stops, gray dot and a hint", async () => {
    installGeo();
    let failNext = false;
    installFetch((url) => {
      if (url.includes("/api/stops/") && url.includes("/arrivals")) {
        return ok(arrivalsFor("RAIL1", "RAIL STOP"));
      }
      if (url.includes("kind=rail")) {
        return failNext
          ? fail()
          : ok({ stops: [stop("RAIL1", "RAIL STOP", 900)] });
      }
      if (url.includes("kind=bus")) return ok({ stops: [] });
      throw new Error(`unexpected fetch ${url}`);
    });
    const user = userEvent.setup();

    await renderSection();
    expect(await screen.findByText("RAIL STOP")).toBeInTheDocument();
    expect(screen.getByText("Location current")).toBeInTheDocument();

    failNext = true;
    await user.click(
      screen.getByRole("button", { name: "Find nearest stops" }),
    );

    expect(
      await screen.findByText("Could not load nearest stops."),
    ).toBeInTheDocument();
    expect(screen.getByText("RAIL STOP")).toBeInTheDocument();
    expect(screen.getByText("Location stale")).toBeInTheDocument();
  });

  test("a first-load query failure shows a notice with Retry", async () => {
    installGeo();
    installFetch((url) => {
      if (url.includes("kind=rail")) return fail();
      if (url.includes("kind=bus")) return ok({ stops: [] });
      if (url.includes("/arrivals")) return ok(arrivalsFor("S1", "S1"));
      throw new Error(`unexpected fetch ${url}`);
    });
    const user = userEvent.setup();

    await renderSection();

    expect(await screen.findByText("Could not find nearest stops.")).toBeInTheDocument();
    await user.click(within(screen.getByRole("status", { name: /nearest/i })).getByRole("button", { name: "Retry" }));
    expect(screen.getByText("Location stale")).toBeInTheDocument();
  });
});

describe("NearestStations collapse and placement", () => {
  test("collapse hides the GPS button and entries, persists, and skips geolocation after remount", async () => {
    const { getCurrentPosition } = installGeo();
    standardFetch({ rail: stop("RAIL1", "RAIL STOP", 900) });
    const user = userEvent.setup();

    const view = await renderSection();
    expect(await screen.findByText("RAIL STOP")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /Nearest station/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("button", { name: "Find nearest stops" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("RAIL STOP")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "false")).toBe(true);

    view.unmount();
    getCurrentPosition.mockClear();
    await renderSection();
    expect(
      screen.getByRole("button", { name: /Nearest station/ }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  test("expanding a persisted collapsed section auto-locates when granted", async () => {
    localStorage.setItem(COLLAPSED_KEY, "true");
    const { getCurrentPosition } = installGeo();
    standardFetch();
    const user = userEvent.setup();

    await renderSection();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Nearest station/ }));

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
  });

  test("collapsed on mount skips geolocation entirely", async () => {
    localStorage.setItem(COLLAPSED_KEY, "true");
    const { getCurrentPosition } = installGeo();

    await renderSection();

    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
});
