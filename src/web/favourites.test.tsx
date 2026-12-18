// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test } from "vitest";
import { FavouritesProvider, FAVOURITES_KEY, useFavourites } from "./favourites";

function Probe() {
  const { favourites, isFavourite, toggleFavourite } = useFavourites();

  return (
    <div>
      <output data-testid="ids">{favourites.join(",")}</output>
      <button type="button" onClick={() => toggleFavourite("1005840")}>
        {isFavourite("1005840") ? "Remove A" : "Add A"}
      </button>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe("FavouritesProvider", () => {
  test("adds and removes a stop, persisting to localStorage", async () => {
    const user = userEvent.setup();
    render(
      <FavouritesProvider>
        <Probe />
      </FavouritesProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Add A" }));
    expect(screen.getByTestId("ids")).toHaveTextContent("1005840");
    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([
      "1005840",
    ]);

    await user.click(screen.getByRole("button", { name: "Remove A" }));
    expect(screen.getByTestId("ids")).toHaveTextContent("");
    expect(JSON.parse(localStorage.getItem(FAVOURITES_KEY) ?? "[]")).toEqual([]);
  });

  test("restores favourites after a reload", () => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(["1005840"]));
    const first = render(
      <FavouritesProvider>
        <Probe />
      </FavouritesProvider>,
    );
    expect(screen.getByTestId("ids")).toHaveTextContent("1005840");
    first.unmount();

    render(
      <FavouritesProvider>
        <Probe />
      </FavouritesProvider>,
    );
    expect(screen.getByTestId("ids")).toHaveTextContent("1005840");
    expect(screen.getByRole("button", { name: "Remove A" })).toBeInTheDocument();
  });

  test("ignores corrupt stored data", () => {
    localStorage.setItem(FAVOURITES_KEY, "{not-json");

    render(
      <FavouritesProvider>
        <Probe />
      </FavouritesProvider>,
    );

    expect(screen.getByTestId("ids")).toHaveTextContent("");
  });
});
