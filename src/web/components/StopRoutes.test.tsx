// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { StopRoute } from "../types";
import { StopRoutes } from "./StopRoutes";

const busRoute = (shortName: string): StopRoute => ({
  id: `bus-${shortName}`,
  shortName,
  longName: `Route ${shortName}`,
  color: "006CFF",
  textColor: "FFFFFF",
  mode: "bus",
});

const railRoute = (mode: StopRoute["mode"], shortName: string): StopRoute => ({
  id: `rail-${shortName}`,
  shortName,
  longName: "Ampang Line",
  color: "e57200",
  textColor: "FFFFFF",
  mode,
});

describe("StopRoutes", () => {
  test("renders nothing when the stop has no route list", () => {
    const { container } = render(<StopRoutes routes={undefined} />);

    expect(container).toBeEmptyDOMElement();
    expect(render(<StopRoutes routes={[]} />).container).toBeEmptyDOMElement();
  });

  test("caps bus codes at four and shows the remaining count", () => {
    render(
      <StopRoutes
        routes={["151", "171", "173", "180", "190"].map(busRoute)}
      />,
    );

    expect(screen.getByText("BUS")).toBeInTheDocument();
    for (const code of ["151", "171", "173", "180"]) {
      expect(screen.getByText(code)).toBeInTheDocument();
    }
    expect(screen.queryByText("190")).not.toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
  });

  test("renders a rail line with its mode label, code and human name", () => {
    render(<StopRoutes routes={[railRoute("lrt", "AGL")]} />);

    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.getByText("AGL")).toBeInTheDocument();
    expect(screen.getByText("Ampang Line")).toBeInTheDocument();
    expect(document.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  test("keeps LRT, MRT and MRL distinct by label", () => {
    render(
      <StopRoutes
        routes={[
          railRoute("lrt", "KJL"),
          railRoute("mrt", "KGL"),
          railRoute("mrl", "MRL"),
        ]}
      />,
    );

    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.getByText("MRT")).toBeInTheDocument();
    expect(screen.getByText("MONORAIL")).toBeInTheDocument();
    expect(screen.getByText("MRL")).toBeInTheDocument();
  });
});
