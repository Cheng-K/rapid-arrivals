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

  test("renders a rail line with its icon, mode label and human name", () => {
    const { container } = render(
      <StopRoutes routes={[railRoute("lrt", "AGL")]} />,
    );

    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.queryByText("AGL")).not.toBeInTheDocument();
    expect(screen.getByText("Ampang Line")).toBeInTheDocument();
    expect(container.querySelector(".mode-icon")).toBeNull();
    expect(container.querySelector(".route-badge")).toBeNull();
    const icon = container.querySelector('img[src="/icons/rail_icons/AGL.png"]');
    expect(icon).toHaveAttribute("width", "24");
    expect(icon).toHaveAttribute("height", "24");
    expect(icon).toHaveAttribute("alt", "");
  });

  test("keeps LRT, MRT and MRL distinct by label and rail icon", () => {
    const { container } = render(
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
    expect(screen.queryByText("MRL")).not.toBeInTheDocument();
    for (const code of ["KJL", "KGL", "MRL"]) {
      expect(
        container.querySelector(`img[src="/icons/rail_icons/${code}.png"]`),
      ).not.toBeNull();
    }
  });

  test("keeps the text chip and mode glyph for a rail line without an icon", () => {
    const { container } = render(
      <StopRoutes routes={[railRoute("lrt", "NEW")]} />,
    );

    expect(screen.getByText("LRT")).toBeInTheDocument();
    expect(screen.getByText("NEW")).toBeInTheDocument();
    expect(container.querySelector(".rail-line-icon")).toBeNull();
    expect(container.querySelector(".route-badge")).not.toBeNull();
    expect(container.querySelector(".mode-icon svg")).not.toBeNull();
  });

  test("renders the bus mode glyph at its search-row size", () => {
    const { container } = render(<StopRoutes routes={[busRoute("151")]} />);

    const icon = container.querySelector(".mode-icon svg");
    expect(icon).toHaveAttribute("width", "20");
    expect(icon).toHaveAttribute("height", "20");
  });

  test("bus route badges link to the line screen", () => {
    render(<StopRoutes routes={[busRoute("151")]} />);

    const link = screen.getByRole("link", { name: "BUS 151 · Route 151" });
    expect(link).toHaveAttribute("href", "#/lines/bus-151");
    expect(link).toHaveTextContent("151");
    expect(link).toHaveClass("route-badge");
  });

  test("encodes route ids in bus line links", () => {
    render(
      <StopRoutes routes={[{ ...busRoute("151"), id: "U 3030" }]} />,
    );

    expect(screen.getByRole("link", { name: /BUS 151/ })).toHaveAttribute(
      "href",
      "#/lines/U%203030",
    );
  });

  test("rail route rows link to the line screen and show the line icon", () => {
    render(<StopRoutes routes={[railRoute("lrt", "AGL")]} />);

    const link = screen.getByRole("link", {
      name: "LRT AGL · Ampang Line",
    });
    expect(link).toHaveAttribute("href", "#/lines/rail-AGL");
    expect(link).not.toHaveTextContent("AGL");
    expect(link).toHaveTextContent("Ampang Line");
    expect(
      link.querySelector('img[src="/icons/rail_icons/AGL.png"]'),
    ).not.toBeNull();
  });

  test("rail rows link to the line screen and show the BRT icon", () => {
    const brtRoute: StopRoute = {
      id: "BRT1",
      shortName: "BRT",
      longName: "BRT Sunway Line",
      color: "007A33",
      textColor: "FFFFFF",
      mode: "brt",
    };
    const { container } = render(<StopRoutes routes={[brtRoute]} />);

    const link = screen.getByRole("link", {
      name: "BRT BRT · BRT Sunway Line",
    });
    expect(link).toHaveAttribute("href", "#/lines/BRT1");
    expect(link).toHaveTextContent("BRT Sunway Line");
    expect(container.querySelector(".route-badge")).toBeNull();
    expect(
      container.querySelector('img[src="/icons/rail_icons/BRT.png"]'),
    ).not.toBeNull();
  });

  test("maps each mode to its Font Awesome 6 glyph when no line icon applies", () => {
    expect(renderedModeIconPath(busRoute("151"))).toBe(iconPath(FaBus));

    const brtRoute: StopRoute = {
      ...railRoute("brt", "BRT"),
      longName: "BRT Line",
    };
    expect(renderedModeIconPath(brtRoute)).toBeUndefined();
    expect(renderedModeIconPath(railRoute("lrt", "KJL"))).toBeUndefined();
    expect(renderedModeIconPath(railRoute("mrt", "KGL"))).toBeUndefined();
    expect(renderedModeIconPath(railRoute("mrl", "MRL"))).toBeUndefined();
    expect(renderedModeIconPath(railRoute("lrt", "NEW"))).toBe(
      iconPath(FaTrain),
    );
    expect(renderedModeIconPath(railRoute("mrt", "NEW"))).toBe(
      iconPath(FaTrainSubway),
    );
    expect(renderedModeIconPath(railRoute("mrl", "NEW"))).toBe(
      iconPath(FaTrainTram),
    );
    expect(renderedModeIconPath(railRoute("brt", "NEW"))).toBe(iconPath(FaBus));
  });
});
