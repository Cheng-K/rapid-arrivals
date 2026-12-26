// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FAVOURITES_KEY, FavouritesProvider } from "../favourites";
import type { ArrivalsResponse } from "../types";
import { Home } from "./Home";

const ok = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const arrivals: ArrivalsResponse = {
  stop: { id: "S1", name: "FAVOURITE STOP", lat: 3.1, lon: 101.6 },
  serverTime: new Date().toISOString(),
  arrivals: [],
  vehicles: [],
  attribution: "Data by data.gov.my, CC BY 4.0",
};

async function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <FavouritesProvider>
        <Home />
      </FavouritesProvider>
    </QueryClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });

  return view;
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: vi.fn(async () => ({ state: "prompt" })) },
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: vi.fn() },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/stops?q=")) return ok({ stops: [] });
      if (url.includes("kind=")) return ok({ stops: [] });
      if (url.includes("/arrivals")) return ok(arrivals);
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Home nearest section", () => {
  test("shows the section below search when there are no favourites", async () => {
    await renderHome();

    const section = screen.getByRole("button", {
      name: /Nearest station/,
    }).closest("section");
    const search = screen.getByLabelText("Search stops");
    expect(section).not.toBeNull();
    expect(
      search.compareDocumentPosition(section!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("No favourite stops yet.")).toBeInTheDocument();
  });

  test("shows the section above favourites", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(["S1"]));
    await renderHome();

    expect(await screen.findByText("FAVOURITE STOP")).toBeInTheDocument();
    const section = screen.getByRole("button", {
      name: /Nearest station/,
    }).closest("section");
    const heading = screen.getByRole("heading", { name: "Favourite stops" });
    expect(
      section!.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  test("hides the entire section while search text is present", async () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(["S1"]));
    const user = userEvent.setup();
    await renderHome();

    expect(screen.getByRole("button", { name: /Nearest station/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search stops"), "alam");

    expect(
      screen.queryByRole("button", { name: /Nearest station/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("FAVOURITE STOP")).not.toBeInTheDocument();
  });
});
