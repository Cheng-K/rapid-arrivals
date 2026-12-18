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

const arrivalsFor = (etaSec = 125): ArrivalsResponse => ({
  stop: { id: STOP_ID, name: STOP_NAME },
  serverTime: "2026-12-13T05:00:00.000Z",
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

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setVisibility("visible");
});

describe("home screen", () => {
  test("shows pinned stops with inline arrivals and attribution", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    installFetch();

    renderApp();

    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByText("821")).toBeInTheDocument();
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("3 min");
    expect(screen.getByText("LIVE")).toBeInTheDocument();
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
      screen.getByRole("button", { name: `Unpin ${STOP_NAME}` }),
    );

    expect(screen.queryByText(STOP_NAME)).not.toBeInTheDocument();
    expect(screen.getByText("No stops pinned yet.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([]);
  });

  test("an arrivals failure names the problem and recovers on Retry", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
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
  test("pinning a search result adds it to the home screen and survives reload", async () => {
    installFetch();
    const user = userEvent.setup();
    const first = renderApp();

    expect(
      await screen.findByText("No stops pinned yet."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Search stops" }));
    await screen.findByRole("heading", { name: "Search stops" });

    await user.type(screen.getByLabelText("Search stops"), "setia");
    const pin = await screen.findByRole("button", {
      name: `Pin ${STOP_NAME}`,
    });
    await user.click(pin);

    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([
      STOP_ID,
    ]);
    expect(
      screen.getByRole("button", { name: `Unpin ${STOP_NAME}` }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("link", { name: /my public tracker/i }),
    );
    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("3 min");

    first.unmount();
    renderApp();
    expect(await screen.findByText(STOP_NAME)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Unpin ${STOP_NAME}` }),
    ).toBeInTheDocument();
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
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(screen.getByRole("timer")).toHaveTextContent("Now");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("polling pauses while the document is hidden", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify([STOP_ID]));
    const fetchMock = installFetch();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    renderApp();

    await screen.findByText(STOP_NAME);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      setVisibility("visible");
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
