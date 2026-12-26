// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FavouritesProvider } from "../favourites";
import type { ArrivalsResponse } from "../types";
import { StopCard } from "./StopCard";

const arrivals: ArrivalsResponse = {
  stop: { id: "S1", name: "TEST STOP", lat: 3.1, lon: 101.6 },
  serverTime: new Date().toISOString(),
  arrivals: [],
  vehicles: [],
  attribution: "Data by data.gov.my, CC BY 4.0",
};

function renderCard(distanceM?: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => arrivals,
    })),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <FavouritesProvider>
        <StopCard stopId="S1" distanceM={distanceM} />
      </FavouritesProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("StopCard distance", () => {
  test("renders a muted distance label in the header when provided", async () => {
    const { container } = renderCard(350);

    expect(await screen.findByText("350 m away")).toBeInTheDocument();
    const header = container.querySelector(".card-header");
    expect(header).toContainElement(screen.getByText("350 m away"));
    expect(screen.getByText("350 m away")).toHaveClass("card-distance");
  });

  test("renders no distance label when omitted", async () => {
    const { container } = renderCard();

    await screen.findByRole("heading", { name: "TEST STOP" });
    expect(container.querySelector(".card-distance")).toBeNull();
  });
});
