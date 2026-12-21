// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "./App";
import { FAVOURITES_KEY, FavouritesProvider } from "./favourites";
import type { ArrivalsResponse } from "./types";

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
    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([]);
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
    expect(screen.getByText("AGL")).toBeInTheDocument();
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
