// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import type { IconType } from "react-icons";
import {
  FaBus,
  FaTrain,
  FaTrainSubway,
  FaTrainTram,
} from "react-icons/fa6";
import { describe, expect, test } from "vitest";
import type { StopRoute } from "../types";
import { StopRoutes } from "./StopRoutes";

function iconPath(Icon: IconType) {
  const { container } = render(<Icon />);
  return container.querySelector("path")?.getAttribute("d");
}

function renderedModeIconPath(route: StopRoute) {
  const { container } = render(<StopRoutes routes={[route]} />);
  return container.querySelector(".mode-icon svg path")?.getAttribute("d");
}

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

  test("maps each mode to its Font Awesome 6 glyph", () => {
    expect(renderedModeIconPath(busRoute("151"))).toBe(iconPath(FaBus));

    const brtRoute: StopRoute = {
      ...railRoute("brt", "BRT"),
      longName: "BRT Line",
    };
    expect(renderedModeIconPath(brtRoute)).toBe(iconPath(FaBus));
    expect(renderedModeIconPath(railRoute("lrt", "KJL"))).toBe(
      iconPath(FaTrain),
    );
    expect(renderedModeIconPath(railRoute("mrt", "KGL"))).toBe(
      iconPath(FaTrainSubway),
    );
    expect(renderedModeIconPath(railRoute("mrl", "MRL"))).toBe(
      iconPath(FaTrainTram),
    );
  });
});
