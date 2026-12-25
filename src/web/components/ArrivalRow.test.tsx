// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { Arrival } from "../types";
import { ArrivalRow } from "./ArrivalRow";

const base: Arrival = {
  routeId: "R1",
  routeShortName: "821",
  routeColor: "21618C",
  routeTextColor: "FFFFFF",
  directionId: "0",
  headsign: "KL Sentral",
  provenance: "live",
  etaSec: 120,
  ageSec: null,
};

describe("ArrivalRow", () => {
  test("renders a provenance plate on every row", () => {
    const cases: [Arrival, string][] = [
      [base, "LIVE"],
      [{ ...base, provenance: "scheduled", ageSec: null }, "SCHEDULED"],
      [
        {
          ...base,
          provenance: "scheduled_headway",
          etaSec: null,
          headwaySec: 1800,
          serviceStart: "06:00",
          serviceEnd: "19:30",
        },
        "EVERY 30 MIN",
      ],
    ];

    for (const [row, label] of cases) {
      const { unmount } = render(
        <ArrivalRow row={row} elapsedSec={0} />,
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    }
  });

  test("renders a headway row as a service span with no countdown", () => {
    render(
      <ArrivalRow
        row={{
          ...base,
          provenance: "scheduled_headway",
          etaSec: null,
          headwaySec: 600,
          serviceStart: "06:35",
          serviceEnd: "00:35 (+1)",
        }}
        elapsedSec={0}
      />,
    );

    expect(screen.getByText("06:35–00:35 (+1)")).toBeInTheDocument();
    expect(screen.getByText("EVERY 10 MIN")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  test("renders a live countdown and vehicle age without a live region", () => {
    render(
      <ArrivalRow row={{ ...base, etaSec: 125, ageSec: 60 }} elapsedSec={0} />,
    );

    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("3 min");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(screen.getByText("1 min old")).toBeInTheDocument();
  });

  test("shows the route short name and destination", () => {
    render(<ArrivalRow row={base} elapsedSec={0} />);

    expect(screen.getByText("821")).toBeInTheDocument();
    expect(screen.getByText("KL Sentral")).toBeInTheDocument();
  });

  test("route block links to the line screen", () => {
    render(<ArrivalRow row={base} elapsedSec={0} />);

    const link = screen.getByRole("link", { name: "Line 821" });
    expect(link).toHaveAttribute("href", "#/lines/R1");
    expect(link).toHaveClass("route-block");
    expect(link).toHaveTextContent("821");
  });

  test("renders a rail line icon instead of the route code chip", () => {
    render(
      <ArrivalRow
        row={{
          ...base,
          routeId: "KGL",
          routeShortName: "KGL",
          routeColor: "047940",
          headsign: "From Kwasa Damansara to Kajang",
        }}
        elapsedSec={0}
      />,
    );

    const link = screen.getByRole("link", { name: "Line KGL" });
    expect(link).toHaveClass("route-block-icon");
    expect(link).not.toHaveTextContent("KGL");
    expect(link).not.toHaveAttribute("style");
    const icon = link.querySelector('img[src="/icons/rail_icons/KGL.png"]');
    expect(icon).toHaveAttribute("width", "24");
    expect(icon).toHaveAttribute("height", "24");
    expect(icon).toHaveAttribute("alt", "");
  });

  test("keeps the coloured text block for codes without a rail icon", () => {
    render(
      <ArrivalRow
        row={{ ...base, routeId: "NEW", routeShortName: "NEW" }}
        elapsedSec={0}
      />,
    );

    const link = screen.getByRole("link", { name: "Line NEW" });
    expect(link).not.toHaveClass("route-block-icon");
    expect(link).toHaveTextContent("NEW");
    expect(link.querySelector("img")).toBeNull();
  });

  test("encodes the route id in the line link", () => {
    render(
      <ArrivalRow row={{ ...base, routeId: "U 3030" }} elapsedSec={0} />,
    );

    expect(screen.getByRole("link", { name: "Line 821" })).toHaveAttribute(
      "href",
      "#/lines/U%203030",
    );
  });

  test("demotes rows at ten minutes of age to last known", () => {
    render(
      <ArrivalRow row={{ ...base, etaSec: 120, ageSec: 90 }} elapsedSec={600} />,
    );

    expect(screen.getByText("LAST KNOWN")).toBeInTheDocument();
    expect(screen.getByText("Last known 10 min ago")).toBeInTheDocument();
    expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/old$/)).not.toBeInTheDocument();
  });

  test("demotes headway rows at ten minutes of age to last known", () => {
    render(
      <ArrivalRow
        row={{
          ...base,
          provenance: "scheduled_headway",
          etaSec: null,
          headwaySec: 1800,
          serviceStart: "06:00",
          serviceEnd: "19:30",
        }}
        elapsedSec={600}
      />,
    );

    expect(screen.getByText("LAST KNOWN")).toBeInTheDocument();
    expect(screen.getByText("Last known 10 min ago")).toBeInTheDocument();
    expect(screen.queryByText("06:00–19:30")).not.toBeInTheDocument();
  });
});
