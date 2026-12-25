// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { FareBreakdown, Stop } from "../types";
import { FareCalculator } from "./FareCalculator";

const KJ15: Stop = {
  id: "KJ15",
  name: "KL SENTRAL - REDONE",
  code: "",
  desc: "",
  lat: 3.116,
  lon: 101.686,
  routes: [
    {
      id: "KJL",
      shortName: "KJL",
      longName: "Kelana Jaya Line",
      color: "D50032",
      textColor: "FFFFFF",
      mode: "lrt",
    },
  ],
};

const MR1: Stop = {
  id: "MR1",
  name: "KL SENTRAL",
  code: "",
  desc: "",
  lat: 3.116,
  lon: 101.686,
  routes: [
    {
      id: "MRL",
      shortName: "MRL",
      longName: "KL Monorail",
      color: "84BD00",
      textColor: "FFFFFF",
      mode: "mrl",
    },
  ],
};

const FARE_KJ15_MR1: FareBreakdown = {
  adult: "4.00",
  cash: "4.00",
  cashless: "3.50",
  concession: "1.90",
  fare: "4.00",
};

const FARE_MR1_KJ15: FareBreakdown = {
  adult: "2.10",
  cash: "2.10",
  cashless: "1.80",
  concession: "0.90",
  fare: "2.10",
};

const ok = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const fail = (status = 502) =>
  ({
    ok: false,
    status,
    json: async () => ({ error: "fare service unavailable" }),
  }) as unknown as Response;

type RouteHandler = (url: string) => Response | Promise<Response> | undefined;

function renderCalculator(
  props: { from?: string; to?: string } = {},
  handler: RouteHandler = () => undefined,
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const response = handler(url);
    if (response) return response;

    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <FareCalculator {...props} />
    </QueryClientProvider>,
  );

  return { ...view, client, fetchMock };
}

function fetchedUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(([input]) => String(input));
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("FareCalculator", () => {
  test("prefills From from the URL, resolves its name and focuses To", async () => {
    window.history.replaceState(null, "", "/#/fare?from=KJ15");
    const { fetchMock } = renderCalculator({ from: "KJ15" }, (url) =>
      url === "/api/fares/stops?q=KJ15" ? ok({ stops: [KJ15] }) : undefined,
    );

    const fromInput = screen.getByLabelText("From");
    const toInput = screen.getByLabelText("To");
    expect(toInput).toHaveFocus();
    expect(
      screen.getByText("Choose From and To stops to see the fare."),
    ).toBeInTheDocument();

    await waitFor(() => expect(fromInput).toHaveValue("KL SENTRAL - REDONE"));
    expect(fetchedUrls(fetchMock)).toContain("/api/fares/stops?q=KJ15");
  });

  test("debounces stop search and shows line badges on selectable results", async () => {
    const { fetchMock } = renderCalculator({}, (url) =>
      url === "/api/fares/stops?q=kl%20sentral"
        ? ok({ stops: [KJ15, MR1] })
        : undefined,
    );
    const user = userEvent.setup();
    const fromInput = screen.getByLabelText("From");

    await user.type(fromInput, "kl sentral");

    const kjResult = await screen.findByRole("button", {
      name: "KL SENTRAL - REDONE",
    });
    expect(
      fetchedUrls(fetchMock).filter((url) =>
        url.startsWith("/api/fares/stops?q="),
      ),
    ).toEqual(["/api/fares/stops?q=kl%20sentral"]);

    const kjRow = kjResult.closest("li");
    expect(kjRow).not.toBeNull();
    const kjRowEl = kjRow as HTMLElement;
    expect(within(kjRowEl).getByText("LRT")).toBeInTheDocument();
    expect(within(kjRowEl).queryByText("KJL")).not.toBeInTheDocument();
    expect(within(kjRowEl).getByText("Kelana Jaya Line")).toBeInTheDocument();
    expect(
      kjRowEl.querySelector('img[src="/icons/rail_icons/KJL.png"]'),
    ).not.toBeNull();

    const mrRow = screen
      .getByRole("button", { name: "KL SENTRAL" })
      .closest("li");
    expect(mrRow).not.toBeNull();
    const mrRowEl = mrRow as HTMLElement;
    expect(within(mrRowEl).getByText("MONORAIL")).toBeInTheDocument();
    expect(within(mrRowEl).queryByText("MRL")).not.toBeInTheDocument();
    expect(within(mrRowEl).getByText("KL Monorail")).toBeInTheDocument();
    expect(
      mrRowEl.querySelector('img[src="/icons/rail_icons/MRL.png"]'),
    ).not.toBeNull();

    await user.click(kjResult);
    expect(fromInput).toHaveValue("KL SENTRAL - REDONE");
    expect(
      fromInput
        .closest(".fare-field")
        ?.querySelector('img[src="/icons/rail_icons/KJL.png"]'),
    ).not.toBeNull();
  });

  test("auto-fetches once both stops are chosen and shows the fare breakdown", async () => {
    const { fetchMock } = renderCalculator({}, (url) => {
      if (url === "/api/fares/stops?q=kl") {
        return ok({ stops: [KJ15, MR1] });
      }
      if (url === "/api/fares/stops?q=monorail") {
        return ok({ stops: [MR1] });
      }
      if (url === "/api/fares?from=KJ15&to=MR1") {
        return ok({ fares: FARE_KJ15_MR1 });
      }

      return undefined;
    });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("From"), "kl");
    await user.click(
      await screen.findByRole("button", { name: "KL SENTRAL - REDONE" }),
    );
    expect(
      fetchedUrls(fetchMock).some((url) => url.startsWith("/api/fares?")),
    ).toBe(false);

    await user.type(screen.getByLabelText("To"), "monorail");
    await user.click(await screen.findByRole("button", { name: "KL SENTRAL" }));

    expect(await screen.findByText("RM 4.00")).toBeInTheDocument();
    expect(screen.getByText("Adult")).toBeInTheDocument();
    expect(screen.getByText("Cashless")).toBeInTheDocument();
    expect(screen.getByText("RM 3.50")).toBeInTheDocument();
    expect(screen.getByText("Concession")).toBeInTheDocument();
    expect(screen.getByText("RM 1.90")).toBeInTheDocument();
    expect(
      screen.getByText("KL SENTRAL - REDONE → KL SENTRAL"),
    ).toBeInTheDocument();
    expect(screen.getByText(/from Rapid KL/)).toBeInTheDocument();
    expect(fetchedUrls(fetchMock)).toContain("/api/fares?from=KJ15&to=MR1");
  });

  test("updates the hash with replaceState when a stop is selected", async () => {
    window.history.replaceState(null, "", "/#/fare");
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    const pushSpy = vi.spyOn(window.history, "pushState");
    renderCalculator({}, (url) =>
      url === "/api/fares/stops?q=kl" ? ok({ stops: [KJ15, MR1] }) : undefined,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("From"), "kl");
    await user.click(
      await screen.findByRole("button", { name: "KL SENTRAL - REDONE" }),
    );

    expect(window.location.hash).toBe("#/fare?from=KJ15");
    expect(replaceSpy).toHaveBeenCalledWith(null, "", "#/fare?from=KJ15");
    expect(pushSpy).not.toHaveBeenCalled();
  });

  test("typing again replaces a selection and updates the URL", async () => {
    window.history.replaceState(null, "", "/#/fare");
    renderCalculator({}, (url) =>
      url === "/api/fares/stops?q=kl" ? ok({ stops: [KJ15, MR1] }) : undefined,
    );
    const user = userEvent.setup();
    const fromInput = screen.getByLabelText("From");

    await user.type(fromInput, "kl");
    await user.click(
      await screen.findByRole("button", { name: "KL SENTRAL - REDONE" }),
    );
    expect(fromInput).toHaveValue("KL SENTRAL - REDONE");
    expect(window.location.hash).toBe("#/fare?from=KJ15");

    await user.clear(fromInput);
    expect(window.location.hash).toBe("#/fare");

    await user.type(fromInput, "kl");
    await user.click(await screen.findByRole("button", { name: "KL SENTRAL" }));
    expect(fromInput).toHaveValue("KL SENTRAL");
    expect(window.location.hash).toBe("#/fare?from=MR1");
  });

  test("swaps From and To, updates the URL and refetches the fare", async () => {
    window.history.replaceState(null, "", "/#/fare?from=KJ15&to=MR1");
    const { fetchMock } = renderCalculator(
      { from: "KJ15", to: "MR1" },
      (url) => {
        if (url === "/api/fares/stops?q=KJ15") return ok({ stops: [KJ15] });
        if (url === "/api/fares/stops?q=MR1") return ok({ stops: [MR1] });
        if (url === "/api/fares?from=KJ15&to=MR1") {
          return ok({ fares: FARE_KJ15_MR1 });
        }
        if (url === "/api/fares?from=MR1&to=KJ15") {
          return ok({ fares: FARE_MR1_KJ15 });
        }

        return undefined;
      },
    );
    const user = userEvent.setup();

    expect(await screen.findByText("RM 4.00")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("From")).toHaveValue("KL SENTRAL - REDONE"),
    );

    await user.click(screen.getByRole("button", { name: "Swap from and to" }));

    expect(screen.getByLabelText("From")).toHaveValue("KL SENTRAL");
    expect(screen.getByLabelText("To")).toHaveValue("KL SENTRAL - REDONE");
    expect(window.location.hash).toBe("#/fare?from=MR1&to=KJ15");
    expect(await screen.findByText("RM 2.10")).toBeInTheDocument();
    expect(screen.queryByText("RM 4.00")).not.toBeInTheDocument();
    expect(fetchedUrls(fetchMock)).toContain("/api/fares?from=MR1&to=KJ15");
  });

  test("shows the same-stop hint and skips the fare request when the URL repeats a stop", async () => {
    window.history.replaceState(null, "", "/#/fare?from=KJ15&to=KJ15");
    const { fetchMock } = renderCalculator(
      { from: "KJ15", to: "KJ15" },
      (url) =>
        url === "/api/fares/stops?q=KJ15" ? ok({ stops: [KJ15] }) : undefined,
    );

    expect(
      await screen.findByText("From and to must be different stops."),
    ).toBeInTheDocument();
    expect(
      fetchedUrls(fetchMock).some((url) => url.startsWith("/api/fares?")),
    ).toBe(false);
  });

  test("blocks picking the same stop for To and shows the hint", async () => {
    const { fetchMock } = renderCalculator({}, (url) =>
      url === "/api/fares/stops?q=kl" ? ok({ stops: [KJ15, MR1] }) : undefined,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("From"), "kl");
    await user.click(await screen.findByRole("button", { name: "KL SENTRAL" }));
    expect(screen.getByLabelText("From")).toHaveValue("KL SENTRAL");

    await user.type(screen.getByLabelText("To"), "kl");
    await user.click(await screen.findByRole("button", { name: "KL SENTRAL" }));

    expect(
      await screen.findByText("From and to must be different stops."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toHaveValue("kl");
    expect(window.location.hash).toBe("#/fare?from=MR1");
    expect(
      fetchedUrls(fetchMock).some((url) => url.startsWith("/api/fares?")),
    ).toBe(false);
  });

  test("shows Checking fare… without disabling the pickers, then renders the result", async () => {
    let finishFare!: (response: Response) => void;
    renderCalculator({ from: "KJ15", to: "MR1" }, (url) => {
      if (url === "/api/fares/stops?q=KJ15") return ok({ stops: [KJ15] });
      if (url === "/api/fares/stops?q=MR1") return ok({ stops: [MR1] });
      if (url === "/api/fares?from=KJ15&to=MR1") {
        return new Promise<Response>((resolve) => {
          finishFare = resolve;
        });
      }

      return undefined;
    });

    expect(screen.getByText("Checking fare…")).toBeInTheDocument();
    expect(screen.getByLabelText("From")).toBeEnabled();
    expect(screen.getByLabelText("To")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Swap from and to" }),
    ).toBeEnabled();

    finishFare(ok({ fares: FARE_KJ15_MR1 }));

    expect(await screen.findByText("RM 4.00")).toBeInTheDocument();
    expect(screen.queryByText("Checking fare…")).not.toBeInTheDocument();
  });

  test("shows Could not get fare. and recovers on Retry while keeping selections", async () => {
    window.history.replaceState(null, "", "/#/fare?from=KJ15&to=MR1");
    let attempts = 0;
    renderCalculator({ from: "KJ15", to: "MR1" }, (url) => {
      if (url === "/api/fares/stops?q=KJ15") return ok({ stops: [KJ15] });
      if (url === "/api/fares/stops?q=MR1") return ok({ stops: [MR1] });
      if (url === "/api/fares?from=KJ15&to=MR1") {
        attempts += 1;

        return attempts === 1 ? fail() : ok({ fares: FARE_KJ15_MR1 });
      }

      return undefined;
    });
    const user = userEvent.setup();

    expect(await screen.findByText("Could not get fare.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("From")).toHaveValue("KL SENTRAL - REDONE"),
    );
    expect(screen.getByLabelText("To")).toHaveValue("KL SENTRAL");

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("RM 4.00")).toBeInTheDocument();
    expect(screen.queryByText("Could not get fare.")).not.toBeInTheDocument();
    expect(attempts).toBe(2);
    expect(screen.getByLabelText("From")).toHaveValue("KL SENTRAL - REDONE");
    expect(window.location.hash).toBe("#/fare?from=KJ15&to=MR1");
  });
});
