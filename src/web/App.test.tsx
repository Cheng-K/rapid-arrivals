// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "./App";
import { FAVOURITES_KEY, FavouritesProvider } from "./favourites";
import type {
  ArrivalsResponse,
  RouteDetailResponse,
  RouteListItem,
} from "./types";

const STOP_ID = "1005840";
const STOP_NAME = "STESEN BRT SETIA JAYA";

const arrivalsFor = (
  etaSec = 125,
  serverTime = new Date().toISOString(),
): ArrivalsResponse => ({
  stop: {
    id: STOP_ID,
    name: STOP_NAME,
    lat: 3.082856,
    lon: 101.612238,
  },
  serverTime,
  arrivals: [
    {
      routeId: "R1",
      routeShortName: "821",
      routeColor: "21618C",
      routeTextColor: "FFFFFF",
      directionId: "0",
      headsign: "KL Sentral",
      provenance: "live",
      etaSec,
      ageSec: 30,
      vehicleId: "V1",
    },
  ],
  vehicles: [],
  attribution: "Data by data.gov.my, CC BY 4.0",
});

const fakeResponse = (body: unknown) =>
  ({
    ok: true,
    status: 200,
    json: async () => body,
  }) as unknown as Response;

function installFetch(arrivals = arrivalsFor()) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url === "/api/health") return fakeResponse({ status: "ok" });
    if (url.includes("/arrivals")) return fakeResponse(arrivals);

    if (url.startsWith("/api/stops?q=")) {
      return fakeResponse({
        stops: [
          {
            id: STOP_ID,
            name: STOP_NAME,
            code: "B1000",
            desc: "",
            lat: 3.082856,
            lon: 101.612238,
          },
        ],
      });
    }

    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", mock);

  return mock;
}

function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <FavouritesProvider>
        <App />
      </FavouritesProvider>
    </QueryClientProvider>,
  );
}

const lineRoutes: RouteListItem[] = [
  {
    id: "P0040",
    shortName: "PJ04",
    longName: "Route PJ04",
    color: "006CFF",
    textColor: "FFFFFF",
    mode: "bus",
    agencyId: "rapidkl",
    directionCount: 1,
    stopCount: 37,
  },
  {
    id: "MRL",
    shortName: "MRL",
    longName: "KL Monorail",
    color: "84BD00",
    textColor: "FFFFFF",
    mode: "mrl",
    agencyId: "rapidrail",
    directionCount: 2,
    stopCount: 11,
  },
  {
    id: "KGL",
    shortName: "KGL",
    longName: "Kajang Line",
    color: "00A88F",
    textColor: "FFFFFF",
    mode: "mrt",
    agencyId: "rapidrail",
    directionCount: 2,
    stopCount: 29,
  },
  {
    id: "BRT",
    shortName: "BRT",
    longName: "BRT Sunway Line",
    color: "007A33",
    textColor: "FFFFFF",
    mode: "brt",
    agencyId: "rapidbus",
    directionCount: 2,
    stopCount: 7,
  },
  {
    id: "AG",
    shortName: "AGL",
    longName: "Ampang Line",
    color: "e57200",
    textColor: "FFFFFF",
    mode: "lrt",
    agencyId: "rapidrail",
    directionCount: 2,
    stopCount: 18,
  },
];

const lineStop = (id: string, name: string, sequence: number) => ({
  id,
  name,
  code: "",
  desc: "",
  lat: 3.1,
  lon: 101.6,
  sequence,
});

function stopLinks() {
  return screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("#/stop/"));
}

function installRoutesFetch(handler: (url: string) => Response | undefined) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url === "/api/health") return fakeResponse({ status: "ok" });
    const response = handler(url);
    if (response) return response;

    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", mock);

  return mock;
}

function fetchedUrls(mock: ReturnType<typeof installRoutesFetch>): string[] {
  return mock.mock.calls.map(([input]) => String(input));
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  window.dispatchEvent(new Event("visibilitychange"));
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  setOnline(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/health") {
        return fakeResponse({ status: "ok" });
      }
      throw new Error(`unexpected fetch ${String(input)}`);
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setVisibility("visible");
  setOnline(true);
});

describe("manual refresh on Home", () => {
  test("refreshes every favourite card in the background", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    const staleTime = new Date(Date.now() - 30 * 60_000).toISOString();
    const initial = arrivalsFor(125, staleTime);
    const fresh: ArrivalsResponse = {
      ...arrivalsFor(600, new Date().toISOString()),
      arrivals: initial.arrivals.map((row) => ({
        ...row,
        headsign: "Fresh Sentral",
      })),
    };
    let finishRefresh!: () => void;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/health") {
        return Promise.resolve(fakeResponse({ status: "ok" }));
      }
      if (url.endsWith("?refresh=1")) {
        return new Promise((resolve) => {
          finishRefresh = () => resolve(fakeResponse(fresh));
        });
      }
      if (url.includes("/arrivals"))
        return Promise.resolve(fakeResponse(initial));
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Favourite stops" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Updated 30 min ago")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Refresh favourite stops" }),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/stops/${STOP_ID}/arrivals?refresh=1`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const busy = screen.getByRole("button", { name: "Refreshing arrivals" });
    expect(busy).toBeDisabled();
    expect(busy.querySelectorAll(".refresh-dot")).toHaveLength(3);
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeEnabled();

    finishRefresh();
    expect(await screen.findByText("Fresh Sentral")).toBeInTheDocument();
    expect(screen.getByText("Updated just now")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Refresh favourite stops" }),
    ).toBeEnabled();
  });

  test("keeps a failed favourite's arrivals and notes only that card", async () => {
    const otherId = "S2";
    const otherName = "SECOND STOP";
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID, otherId]));
    const bodyFor = (
      id: string,
      name: string,
      headsign: string,
    ): ArrivalsResponse => ({
      stop: { id, name, lat: 3.08, lon: 101.61 },
      serverTime: new Date(Date.now() - 20 * 60_000).toISOString(),
      arrivals: [{ ...arrivalsFor().arrivals[0], headsign }],
      vehicles: [],
      attribution: "Data by data.gov.my, CC BY 4.0",
    });
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/health") {
        return Promise.resolve(fakeResponse({ status: "ok" }));
      }
      if (url.includes(`/api/stops/${STOP_ID}/arrivals?refresh=1`)) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: async () => ({}),
        });
      }
      if (url.includes(`/api/stops/${otherId}/arrivals?refresh=1`)) {
        return Promise.resolve(
          fakeResponse(bodyFor(otherId, otherName, "Fresh Other")),
        );
      }
      if (url === `/api/stops/${STOP_ID}/arrivals`) {
        return Promise.resolve(
          fakeResponse(bodyFor(STOP_ID, STOP_NAME, "KL Sentral")),
        );
      }
      if (url === `/api/stops/${otherId}/arrivals`) {
        return Promise.resolve(
          fakeResponse(bodyFor(otherId, otherName, "Other Sentral")),
        );
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByText(otherName)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Refresh favourite stops" }),
    );

    expect(await screen.findByText("Fresh Other")).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Could not refresh; showing last known arrivals.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Could not refresh; showing last known arrivals."),
    ).toHaveLength(1);
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
  });

  test("hides the toolbar with no favourites", async () => {
    renderApp();
    expect(
      await screen.findByText("No favourite stops yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Refresh favourite stops" }),
    ).not.toBeInTheDocument();
  });

  test("hides the toolbar while searching", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    installFetch();
    renderApp();
    await screen.findByText(STOP_NAME);
    const user = userEvent.setup();
    await user.type(screen.getByRole("searchbox"), "Stesen");
    expect(
      screen.queryByRole("button", { name: "Refresh favourite stops" }),
    ).not.toBeInTheDocument();
  });
});

describe("home screen", () => {
  test("shows favourite stops with inline arrivals and attribution", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    installFetch();

    renderApp();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByText("821")).toBeInTheDocument();
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("3 min");
    expect(screen.getByText("LIVE")).toBeInTheDocument();
    expect(screen.getByText(/^Updated /)).toBeInTheDocument();
    const heart = screen.getByRole("button", {
      name: `Remove ${STOP_NAME} from favourites`,
    });
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(heart).toHaveClass("favourite-on");
    expect(heart.querySelector("svg")).toHaveAttribute(
      "viewBox",
      "0 0 512 512",
    );
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Data by data.gov.my, CC BY 4.0",
    );
  });

  test("removing a favourite updates localStorage and the home screen together", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    installFetch();
    const user = userEvent.setup();
    renderApp();

    await screen.findByText(STOP_NAME);
    await user.click(
      screen.getByRole("button", {
        name: `Remove ${STOP_NAME} from favourites`,
      }),
    );

    expect(screen.queryByText(STOP_NAME)).not.toBeInTheDocument();
    expect(screen.getByText("No favourite stops yet.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual(
      [],
    );
  });

  test("an arrivals failure names the problem and recovers on Retry", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/health") {
          return fakeResponse({ status: "ok" });
        }
        if (!String(input).includes("/arrivals")) {
          throw new Error("unexpected");
        }
        calls += 1;
        if (calls === 1) throw new Error("network down");

        return fakeResponse(arrivalsFor());
      }),
    );
    const user = userEvent.setup();
    renderApp();

    expect(
      await screen.findByText("Could not load arrivals."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("3 min");
  });
});

describe("search and favourites", () => {
  test("the header shows the brand and KL date without a search link", () => {
    renderApp();

    const banner = screen.getByRole("banner");
    expect(banner).toHaveTextContent("Rapid Arrivals");
    expect(banner).toHaveTextContent(/KL · /);
    expect(
      screen.queryByRole("link", { name: "Search" }),
    ).not.toBeInTheDocument();
  });

  test("the header no longer carries the lines link", () => {
    renderApp();

    const banner = screen.getByRole("banner");
    expect(
      within(banner).queryByRole("link", { name: "Lines" }),
    ).not.toBeInTheDocument();
  });

  test("adding a search result to favourites from home search survives reload", async () => {
    installFetch();
    const user = userEvent.setup();
    const first = renderApp();

    expect(
      await screen.findByText("No favourite stops yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Search stops" }),
    ).not.toBeInTheDocument();

    const search = screen.getByLabelText("Search stops");
    expect(search).toHaveAttribute(
      "placeholder",
      "Search stops by name or location",
    );
    await user.type(search, "setia");
    const add = await screen.findByRole("button", {
      name: `Add ${STOP_NAME} to favourites`,
    });
    expect(add).toHaveAttribute("aria-pressed", "false");
    await user.click(add);

    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([
      STOP_ID,
    ]);
    expect(
      screen.getByRole("button", {
        name: `Remove ${STOP_NAME} from favourites`,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Search stops")).toHaveValue("setia");

    await user.clear(search);
    expect(await screen.findByRole("timer")).toHaveTextContent("3 min");

    first.unmount();
    renderApp();
    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: `Remove ${STOP_NAME} from favourites`,
      }),
    ).toBeInTheDocument();
  });

  test("typing a query replaces favourite cards with results and clearing restores them", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url === "/api/health") return fakeResponse({ status: "ok" });
        if (url.includes("/arrivals")) return fakeResponse(arrivalsFor());
        if (url.startsWith("/api/stops?q=")) {
          return fakeResponse({
            stops: [
              {
                id: "2000001",
                name: "SETIA ALAM",
                code: "SA1000",
                desc: "",
                lat: 3.1,
                lon: 101.5,
              },
            ],
          });
        }

        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByRole("timer")).toHaveTextContent("3 min");
    await user.type(screen.getByLabelText("Search stops"), "alam");
    expect(await screen.findByText("SETIA ALAM")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search stops"));
    expect(await screen.findByRole("timer")).toHaveTextContent("3 min");
  });

  test("clear button appears only when text exists, clears it and keeps focus", async () => {
    installFetch();
    const user = userEvent.setup();
    renderApp();

    expect(
      await screen.findByText("No favourite stops yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();

    const search = screen.getByLabelText("Search stops");
    await user.type(search, "setia");
    const clear = await screen.findByRole("button", {
      name: "Clear search",
    });
    await user.click(clear);

    expect(search).toHaveValue("");
    expect(search).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("No favourite stops yet."),
    ).toBeInTheDocument();
  });

  test("search results show mode-grouped lines for rail and bus stops", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url === "/api/health") return fakeResponse({ status: "ok" });
        if (url.startsWith("/api/stops?q=")) {
          return fakeResponse({
            stops: [
              {
                id: "AG12",
                name: "MIHARJA",
                code: "",
                desc: "",
                lat: 3.120973,
                lon: 101.717922,
                routes: [
                  {
                    id: "AG",
                    shortName: "AGL",
                    longName: "Ampang Line",
                    color: "e57200",
                    textColor: "FFFFFF",
                    mode: "lrt",
                  },
                ],
              },
              {
                id: "1003247",
                name: "KL52 MONORAIL CHOWKIT",
                code: "KL52",
                desc: "",
                lat: 3.166,
                lon: 101.694,
                routes: [
                  {
                    id: "U1510",
                    shortName: "151",
                    longName: "Route 151",
                    color: "006CFF",
                    textColor: "FFFFFF",
                    mode: "bus",
                  },
                  {
                    id: "U1710",
                    shortName: "171",
                    longName: "Route 171",
                    color: "006CFF",
                    textColor: "FFFFFF",
                    mode: "bus",
                  },
                ],
              },
            ],
          });
        }

        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const user = userEvent.setup();
    const { container } = renderApp();

    await user.type(screen.getByLabelText("Search stops"), "ampang");

    expect(await screen.findByText("MIHARJA")).toBeInTheDocument();
    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.getByText("Ampang Line")).toBeInTheDocument();
    expect(screen.queryByText("AGL")).not.toBeInTheDocument();
    expect(
      container.querySelector('img[src="/icons/rail_icons/AGL.png"]'),
    ).not.toBeNull();
    expect(screen.getByText("BUS")).toBeInTheDocument();
    expect(screen.getByText("151")).toBeInTheDocument();
    expect(screen.getByText("171")).toBeInTheDocument();
    expect(container.querySelectorAll(".result-code")).toHaveLength(1);
  });

  test("a search failure names the problem and recovers on Retry", async () => {
    let searchCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url === "/api/health") return fakeResponse({ status: "ok" });
        if (url.includes("/arrivals")) return fakeResponse(arrivalsFor());
        if (url.startsWith("/api/stops?q=")) {
          searchCalls += 1;
          if (searchCalls === 1) throw new Error("network down");

          return fakeResponse({
            stops: [
              {
                id: STOP_ID,
                name: STOP_NAME,
                code: "B1000",
                desc: "",
                lat: 3.08,
                lon: 101.6,
              },
            ],
          });
        }

        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByLabelText("Search stops"), "setia");
    expect(await screen.findByText("Search failed.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("button", {
        name: `Add ${STOP_NAME} to favourites`,
      }),
    ).toBeInTheDocument();
  });
});

describe("lines list", () => {
  test("renders lines grouped by mode with rail first and stop counts", async () => {
    installRoutesFetch((url) =>
      url === "/api/routes" ? fakeResponse({ routes: lineRoutes }) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines");
    renderApp();

    expect(
      await screen.findByRole("heading", { name: "Lines" }),
    ).toBeInTheDocument();
    await screen.findByRole("link", { name: /Ampang Line/ });
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(
      headings.map((heading) =>
        heading.textContent?.replace(/\s+/g, " ").trim(),
      ),
    ).toEqual(["LRT 1", "MRT 1", "MONORAIL 1", "BRT 1", "BUS 1"]);

    expect(document.querySelector("ul.line-list")).toHaveAttribute(
      "role",
      "list",
    );
    const ampang = screen.getByRole("link", { name: /Ampang Line/ });
    expect(ampang).toHaveAttribute("href", "#/lines/AG");
    expect(ampang).not.toHaveTextContent("AGL");
    expect(
      ampang.querySelector('img[src="/icons/rail_icons/AGL.png"]'),
    ).not.toBeNull();
    expect(ampang).toHaveTextContent("18 stops");

    const bus = screen.getByRole("link", { name: /Route PJ04/ });
    expect(bus).toHaveAttribute("href", "#/lines/P0040");
    expect(bus).toHaveTextContent("37 stops");
  });

  test("encodes route ids in line rows", async () => {
    installRoutesFetch((url) =>
      url === "/api/routes"
        ? fakeResponse({
            routes: [{ ...lineRoutes[4], id: "AG 1" }],
          })
        : undefined,
    );
    window.history.replaceState(null, "", "/#/lines");
    renderApp();

    expect(
      await screen.findByRole("link", { name: /Ampang Line/ }),
    ).toHaveAttribute("href", "#/lines/AG%201");
  });

  test("mode filter chips set aria-pressed and request the chosen mode", async () => {
    const fetchMock = installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url === "/api/routes?mode=mrt") {
        return fakeResponse({ routes: [lineRoutes[2]] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole("link", { name: /Ampang Line/ });
    const all = screen.getByRole("button", { name: "All" });
    const mrt = screen.getByRole("button", { name: "MRT" });
    expect(all).toHaveAttribute("aria-pressed", "true");
    expect(mrt).toHaveAttribute("aria-pressed", "false");

    await user.click(mrt);

    expect(mrt).toHaveAttribute("aria-pressed", "true");
    expect(all).toHaveAttribute("aria-pressed", "false");
    expect(
      await screen.findByRole("link", { name: /Kajang Line/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Ampang Line/ }),
    ).not.toBeInTheDocument();
    expect(fetchedUrls(fetchMock)).toContain("/api/routes?mode=mrt");
  });

  test("search debounces and requests q from the server", async () => {
    const fetchMock = installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url === "/api/routes?q=ampang") {
        return fakeResponse({ routes: [lineRoutes[4]] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole("link", { name: /Ampang Line/ });
    const search = screen.getByLabelText("Search lines");
    expect(search).toHaveAttribute(
      "placeholder",
      "Search lines by number or name",
    );
    await user.type(search, "ampang");

    await waitFor(() => {
      expect(fetchedUrls(fetchMock)).toContain("/api/routes?q=ampang");
    });
    expect(
      fetchedUrls(fetchMock).filter((url) => url.startsWith("/api/routes?q=")),
    ).toEqual(["/api/routes?q=ampang"]);
  });

  test("search and mode combine into q and mode params", async () => {
    const fetchMock = installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url.startsWith("/api/routes?")) {
        return fakeResponse({ routes: [lineRoutes[4]] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole("link", { name: /Ampang Line/ });
    await user.click(screen.getByRole("button", { name: "LRT" }));
    await user.type(screen.getByLabelText("Search lines"), "ampang");

    await waitFor(() => {
      expect(fetchedUrls(fetchMock)).toContain("/api/routes?q=ampang&mode=lrt");
    });
  });

  test("shows an empty state when a search has no matches", async () => {
    installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url.startsWith("/api/routes?q=")) {
        return fakeResponse({ routes: [] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole("link", { name: /Ampang Line/ });
    await user.type(screen.getByLabelText("Search lines"), "zzz");

    expect(
      await screen.findByText("No lines match “zzz”."),
    ).toBeInTheDocument();
  });

  test("shows an empty state when the selected mode has no lines", async () => {
    installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url === "/api/routes?mode=mrl") {
        return fakeResponse({ routes: [] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    await screen.findByRole("link", { name: /Ampang Line/ });
    await user.click(screen.getByRole("button", { name: "Monorail" }));

    expect(
      await screen.findByText("No lines in this mode."),
    ).toBeInTheDocument();
  });

  test("a lines failure names the problem and recovers on Retry", async () => {
    let calls = 0;
    installRoutesFetch((url) => {
      if (url !== "/api/routes") return undefined;
      calls += 1;
      if (calls === 1) throw new Error("network down");

      return fakeResponse({ routes: lineRoutes });
    });
    window.history.replaceState(null, "", "/#/lines");
    const user = userEvent.setup();
    renderApp();

    expect(
      await screen.findByText("Could not load lines."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("link", { name: /Ampang Line/ }),
    ).toBeInTheDocument();
  });

  test("keeps the offline notice strip off the lines screen", () => {
    installRoutesFetch((url) =>
      url === "/api/routes" ? fakeResponse({ routes: lineRoutes }) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines");
    setOnline(false);
    renderApp();

    expect(screen.queryByText("OFFLINE")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lines" })).toBeInTheDocument();
  });
});

describe("line detail", () => {
  test("single pattern shows heading, stop sequence and stop links", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[4],
      patterns: [
        {
          directionId: "0",
          headsign: "From Ampang to Sentul Timur",
          loop: false,
          stops: [
            lineStop("AG18", "AMPANG", 1),
            lineStop("AG1", "SENTUL TIMUR", 2),
          ],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/AG" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/AG");
    const { container } = renderApp();

    expect(
      await screen.findByRole("heading", { name: "Ampang Line", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All lines/ })).toHaveAttribute(
      "href",
      "#/lines",
    );
    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.queryByText("AGL")).not.toBeInTheDocument();
    expect(
      container.querySelector('img[src="/icons/rail_icons/AGL.png"]'),
    ).not.toBeNull();
    expect(screen.getByText("18 stops")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "From Ampang to Sentul Timur" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 stops")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "From Ampang to Sentul Timur" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector("ol.stop-sequence")).toHaveAttribute(
      "role",
      "list",
    );
    expect(stopLinks().map((link) => link.getAttribute("href"))).toEqual([
      "#/stop/AG18",
      "#/stop/AG1",
    ]);
    expect(stopLinks().map((link) => link.textContent)).toEqual([
      "1 AMPANG",
      "2 SENTUL TIMUR",
    ]);
  });

  test("direction patterns show headsign tabs and switching changes the stops", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[4],
      patterns: [
        {
          directionId: "0",
          headsign: "From Ampang to Sentul Timur",
          loop: false,
          stops: [
            lineStop("AG18", "AMPANG", 1),
            lineStop("AG1", "SENTUL TIMUR", 2),
          ],
        },
        {
          directionId: "1",
          headsign: "From Sentul Timur to Ampang",
          loop: false,
          stops: [
            lineStop("AG1", "SENTUL TIMUR", 1),
            lineStop("AG18", "AMPANG", 2),
          ],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/AG" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/AG");
    const user = userEvent.setup();
    renderApp();

    const firstTab = await screen.findByRole("button", {
      name: "From Ampang to Sentul Timur",
    });
    const secondTab = screen.getByRole("button", {
      name: "From Sentul Timur to Ampang",
    });
    expect(firstTab).toHaveAttribute("aria-pressed", "true");
    expect(secondTab).toHaveAttribute("aria-pressed", "false");
    expect(stopLinks().map((link) => link.textContent)).toEqual([
      "1 AMPANG",
      "2 SENTUL TIMUR",
    ]);

    await user.click(secondTab);

    expect(secondTab).toHaveAttribute("aria-pressed", "true");
    expect(firstTab).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("heading", { name: "From Sentul Timur to Ampang" }),
    ).toBeInTheDocument();
    expect(stopLinks().map((link) => link.textContent)).toEqual([
      "1 SENTUL TIMUR",
      "2 AMPANG",
    ]);
  });

  test("same-direction variants show stop-count tabs", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[0],
      patterns: [
        {
          directionId: "0",
          headsign: "Toward City",
          loop: false,
          stops: [lineStop("S1", "ALPHA", 1), lineStop("S2", "BETA", 2)],
        },
        {
          directionId: "0",
          headsign: "Toward City via Campus",
          loop: false,
          stops: [
            lineStop("S1", "ALPHA", 1),
            lineStop("S2", "BETA", 2),
            lineStop("S3", "GAMMA", 3),
          ],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/P0040" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/P0040");
    const user = userEvent.setup();
    renderApp();

    const twoStops = await screen.findByRole("button", { name: "2 stops" });
    const threeStops = screen.getByRole("button", { name: "3 stops" });
    expect(twoStops).toHaveAttribute("aria-pressed", "true");
    expect(threeStops).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("heading", { name: "Toward City" }),
    ).toBeInTheDocument();

    await user.click(threeStops);

    expect(threeStops).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("heading", { name: "Toward City via Campus" }),
    ).toBeInTheDocument();
    expect(stopLinks()).toHaveLength(3);
  });

  test("equal-count same-direction variants get distinct tab labels", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[0],
      patterns: [
        {
          directionId: "0",
          headsign: "Toward City",
          loop: true,
          stops: [lineStop("S1", "ALPHA", 1), lineStop("S2", "BETA", 2)],
        },
        {
          directionId: "0",
          headsign: "Toward City",
          loop: true,
          stops: [lineStop("S1", "ALPHA", 1), lineStop("S3", "GAMMA", 2)],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/T7650" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/T7650");
    const user = userEvent.setup();
    renderApp();

    const tabA = await screen.findByRole("button", { name: "2 stops A" });
    const tabB = screen.getByRole("button", { name: "2 stops B" });
    expect(tabA).toHaveAttribute("aria-pressed", "true");
    expect(tabB).toHaveAttribute("aria-pressed", "false");

    await user.click(tabB);

    expect(tabB).toHaveAttribute("aria-pressed", "true");
    expect(stopLinks().map((link) => link.textContent)).toEqual([
      "1 ALPHA",
      "2 GAMMA",
    ]);
  });

  test("loops show the loop note and the repeated terminal stop", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[3],
      patterns: [
        {
          directionId: "0",
          headsign: "Sunway Loop",
          loop: true,
          stops: [
            lineStop("BRT1", "SUNWAY-SETIA JAYA", 1),
            lineStop("BRT2", "SETIA JAYA", 2),
            lineStop("BRT1", "SUNWAY-SETIA JAYA", 3),
          ],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/BRT" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/BRT");
    renderApp();

    expect(
      await screen.findByRole("heading", { name: "Sunway Loop" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Loop · returns to SUNWAY-SETIA JAYA"),
    ).toBeInTheDocument();
    expect(stopLinks().map((link) => link.textContent)).toEqual([
      "1 SUNWAY-SETIA JAYA",
      "2 SETIA JAYA",
      "3 SUNWAY-SETIA JAYA",
    ]);
    expect(
      screen.queryByRole("button", { name: "Sunway Loop" }),
    ).not.toBeInTheDocument();
  });

  test("an empty pattern shows a fallback hint", async () => {
    const detail: RouteDetailResponse = {
      route: lineRoutes[4],
      patterns: [
        {
          directionId: "0",
          headsign: "Empty Pattern",
          loop: false,
          stops: [],
        },
      ],
    };
    installRoutesFetch((url) =>
      url === "/api/routes/AG" ? fakeResponse(detail) : undefined,
    );
    window.history.replaceState(null, "", "/#/lines/AG");
    renderApp();

    expect(
      await screen.findByRole("heading", { name: "Empty Pattern" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No stops listed for this pattern."),
    ).toBeInTheDocument();
  });

  test("an unknown line shows the error notice and recovers on Retry", async () => {
    let calls = 0;
    const detail: RouteDetailResponse = {
      route: lineRoutes[4],
      patterns: [
        {
          directionId: "0",
          headsign: "From Ampang to Sentul Timur",
          loop: false,
          stops: [lineStop("AG18", "AMPANG", 1)],
        },
      ],
    };
    installRoutesFetch((url) => {
      if (url !== "/api/routes/NOPE") return undefined;
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: "route not found" }),
        } as unknown as Response;
      }

      return fakeResponse(detail);
    });
    window.history.replaceState(null, "", "/#/lines/NOPE");
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByText("Could not load line.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All lines/ })).toHaveAttribute(
      "href",
      "#/lines",
    );
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("heading", { name: "Ampang Line", level: 1 }),
    ).toBeInTheDocument();
  });
});

describe("offline and last known", () => {
  test("shows the offline notice strip while offline and hides it when back online", async () => {
    installFetch();
    setOnline(false);
    renderApp();

    expect(screen.getByRole("status")).toHaveTextContent(
      "OFFLINEShowing last known arrivals.",
    );

    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.queryByText("OFFLINE")).not.toBeInTheDocument();
  });

  test("keeps the arrivals strip off the about screen", () => {
    window.history.replaceState(null, "", "/#/about");
    setOnline(false);
    renderApp();

    expect(screen.queryByText("OFFLINE")).not.toBeInTheDocument();
  });

  test("renders cached arrivals as last known based on serverTime age", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    const twelveMinutesAgo = new Date(Date.now() - 12 * 60_000).toISOString();
    installFetch(arrivalsFor(125, twelveMinutesAgo));

    renderApp();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByText("LAST KNOWN")).toBeInTheDocument();
    expect(screen.getByText("Last known 12 min ago")).toBeInTheDocument();
    expect(screen.getByText("Updated 12 min ago")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });
});

describe("bottom navigation", () => {
  function navLinks() {
    const nav = screen.getByRole("navigation", { name: "Primary" });

    return {
      home: within(nav).getByRole("link", { name: "Home" }),
      lines: within(nav).getByRole("link", { name: "Lines" }),
      fare: within(nav).getByRole("link", { name: "Fare" }),
    };
  }

  test("shows Home, Lines and Fare tabs with icons and labels on every screen", () => {
    const first = renderApp();
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link");

    expect(links.map((link) => link.textContent)).toEqual([
      "Home",
      "Lines",
      "Fare",
    ]);
    expect(navLinks().home).toHaveAttribute("href", "#/");
    expect(navLinks().lines).toHaveAttribute("href", "#/lines");
    expect(navLinks().fare).toHaveAttribute("href", "#/fare");
    for (const link of links) {
      expect(link.querySelector("svg")).not.toBeNull();
    }
    first.unmount();

    window.history.replaceState(null, "", "/#/about");
    renderApp();
    expect(
      screen.getByRole("navigation", { name: "Primary" }),
    ).toBeInTheDocument();
  });

  test("marks Home active on home and stop detail", async () => {
    const first = renderApp();
    expect(navLinks().home).toHaveAttribute("aria-current", "page");
    expect(navLinks().lines).not.toHaveAttribute("aria-current");
    expect(navLinks().fare).not.toHaveAttribute("aria-current");
    first.unmount();

    installFetch();
    window.history.replaceState(null, "", `/#/stop/${STOP_ID}`);
    renderApp();
    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(navLinks().home).toHaveAttribute("aria-current", "page");
    expect(navLinks().lines).not.toHaveAttribute("aria-current");
    expect(navLinks().fare).not.toHaveAttribute("aria-current");
  });

  test("marks Lines active on the lines list and line detail", async () => {
    installRoutesFetch((url) => {
      if (url === "/api/routes") return fakeResponse({ routes: lineRoutes });
      if (url === "/api/routes/AG") {
        return fakeResponse({ route: lineRoutes[4], patterns: [] });
      }

      return undefined;
    });
    window.history.replaceState(null, "", "/#/lines");
    const first = renderApp();
    await screen.findByRole("heading", { name: "Lines" });
    expect(navLinks().lines).toHaveAttribute("aria-current", "page");
    expect(navLinks().home).not.toHaveAttribute("aria-current");
    expect(navLinks().fare).not.toHaveAttribute("aria-current");
    first.unmount();

    window.history.replaceState(null, "", "/#/lines/AG");
    renderApp();
    expect(
      await screen.findByRole("heading", { name: "Ampang Line", level: 1 }),
    ).toBeInTheDocument();
    expect(navLinks().lines).toHaveAttribute("aria-current", "page");
    expect(navLinks().home).not.toHaveAttribute("aria-current");
  });

  test("marks Fare active on the fare screen and nothing active on about", () => {
    window.history.replaceState(null, "", "/#/fare");
    const first = renderApp();
    expect(navLinks().fare).toHaveAttribute("aria-current", "page");
    expect(navLinks().home).not.toHaveAttribute("aria-current");
    expect(navLinks().lines).not.toHaveAttribute("aria-current");
    first.unmount();

    window.history.replaceState(null, "", "/#/about");
    renderApp();
    for (const link of Object.values(navLinks())) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });
});

describe("about", () => {
  test("footer links to the about screen", () => {
    renderApp();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "#/about",
    );
  });

  test("explains holiday limits, install steps and offline last-known behaviour", async () => {
    window.history.replaceState(null, "", "/#/about");
    renderApp();

    expect(
      await screen.findByRole("heading", { name: "About" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Public holidays" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/rapid-bus-mrtfeeder/)).toBeInTheDocument();
    expect(screen.getByText(/rapid-bus-kl/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Install on your phone" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Offline and last known arrivals" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/10 minutes/)).toBeInTheDocument();
  });
});

describe("polling and countdown", () => {
  test("the countdown ticks locally without a network request per tick", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    const fetchMock = installFetch(arrivalsFor(3));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    renderApp();

    await screen.findByText(STOP_NAME);
    expect(screen.getByRole("timer")).toHaveTextContent("1 min");
    expect(arrivalCalls(fetchMock)).toBe(1);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(screen.getByRole("timer")).toHaveTextContent("Now");
    expect(arrivalCalls(fetchMock)).toBe(1);
  });

  test("polling pauses while the document is hidden", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    const fetchMock = installFetch();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    renderApp();

    await screen.findByText(STOP_NAME);
    expect(arrivalCalls(fetchMock)).toBe(1);

    setVisibility("hidden");
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(arrivalCalls(fetchMock)).toBe(1);

    await act(async () => {
      setVisibility("visible");
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(arrivalCalls(fetchMock)).toBe(2);
  });
});

function arrivalCalls(mock: ReturnType<typeof installFetch>): number {
  return mock.mock.calls.filter(([input]) =>
    String(input).includes("/arrivals"),
  ).length;
}
