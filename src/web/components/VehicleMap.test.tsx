// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Vehicle } from "../types";
import { VehicleMap } from "./VehicleMap";

vi.mock("leaflet", () => ({
  map: vi.fn(),
  tileLayer: vi.fn(),
  marker: vi.fn(),
  divIcon: vi.fn((options: unknown) => options),
  layerGroup: vi.fn(),
  latLngBounds: vi.fn((points: unknown) => ({ points })),
  control: { attribution: vi.fn() },
}));

import * as L from "leaflet";

const STOP = {
  id: "1005840",
  name: "STESEN BRT SETIA JAYA",
  lat: 3.082856,
  lon: 101.612238,
};
const SERVER_TIME = "2026-12-21T10:00:00.000Z";

const vehicle = (overrides: Partial<Vehicle> = {}): Vehicle => ({
  vehicleId: "V1",
  routeId: "R1",
  routeShortName: "821",
  routeColor: "21618C",
  routeTextColor: "FFFFFF",
  lat: 3.083,
  lon: 101.613,
  bearing: 90,
  reportedAt: "2026-12-21T09:59:50.000Z",
  ...overrides,
});

interface FakeMarker {
  latlng: [number, number];
  options: Record<string, unknown>;
  popup: {
    isOpen: ReturnType<typeof vi.fn>;
    setContent: ReturnType<typeof vi.fn>;
  };
  popupContent: string | (() => string) | undefined;
  addTo: ReturnType<typeof vi.fn>;
  bindPopup: ReturnType<typeof vi.fn>;
  getPopup: ReturnType<typeof vi.fn>;
  setLatLng: ReturnType<typeof vi.fn>;
  setIcon: ReturnType<typeof vi.fn>;
}

let mapMock: {
  getContainer: () => HTMLElement;
  fitBounds: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
};
let tileHandlers: Record<string, () => void>;
let markers: FakeMarker[];
let layerMock: {
  addTo: ReturnType<typeof vi.fn>;
  clearLayers: ReturnType<typeof vi.fn>;
  addLayer: ReturnType<typeof vi.fn>;
  removeLayer: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  vi.clearAllMocks();
  tileHandlers = {};
  markers = [];

  vi.mocked(L.map).mockImplementation((container) => {
    mapMock = {
      getContainer: () => container as HTMLElement,
      fitBounds: vi.fn(),
      remove: vi.fn(),
    };
    return mapMock as unknown as L.Map;
  });

  vi.mocked(L.tileLayer).mockImplementation(() => {
    const tile = {
      on: vi.fn((event: string, handler: () => void) => {
        tileHandlers[event] = handler;
        return tile;
      }),
      addTo: vi.fn(() => tile),
    };
    return tile as unknown as L.TileLayer;
  });

  vi.mocked(L.layerGroup).mockImplementation(() => {
    layerMock = {
      addTo: vi.fn(() => layerMock),
      clearLayers: vi.fn(),
      addLayer: vi.fn(),
      removeLayer: vi.fn(),
    };
    return layerMock as unknown as L.LayerGroup;
  });

  vi.mocked(L.control.attribution).mockImplementation(() => {
    const control = { addTo: vi.fn(() => control) };
    return control as unknown as L.Control.Attribution;
  });

  vi.mocked(L.marker).mockImplementation((latlng, options) => {
    const popup = { isOpen: vi.fn(() => false), setContent: vi.fn() };
    const marker: FakeMarker = {
      latlng: latlng as [number, number],
      options: (options ?? {}) as Record<string, unknown>,
      popup,
      popupContent: undefined,
      addTo: vi.fn(() => marker),
      bindPopup: vi.fn((content: string | (() => string)) => {
        marker.popupContent = content;
        return marker;
      }),
      getPopup: vi.fn(() => popup),
      setLatLng: vi.fn((next: [number, number]) => {
        marker.latlng = next;
        return marker;
      }),
      setIcon: vi.fn(() => marker),
    };
    markers.push(marker);
    return marker as unknown as L.Marker;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VehicleMap", () => {
  test("creates the map with OSM tiles and linked attribution", () => {
    const { container } = render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle()]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    const mapElement = container.querySelector(".vehicle-map");
    expect(L.map).toHaveBeenCalledTimes(1);
    expect(vi.mocked(L.map).mock.calls[0][0]).toBe(mapElement);
    expect(L.control.attribution).toHaveBeenCalledWith({ prefix: false });
    expect(L.tileLayer).toHaveBeenCalledTimes(1);

    const [url, options] = vi.mocked(L.tileLayer).mock.calls[0];
    expect(url).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");

    const attribution = document.createElement("div");
    attribution.innerHTML = String(options?.attribution);
    expect(attribution).toHaveTextContent(
      "© OpenStreetMap contributors · Data by data.gov.my, CC BY 4.0",
    );
    expect(
      attribution.querySelector(
        'a[href="https://www.openstreetmap.org/copyright"]',
      ),
    ).toHaveTextContent("OpenStreetMap");
    expect(
      attribution.querySelector('a[href="https://data.gov.my"]'),
    ).toHaveTextContent("data.gov.my");
    expect(
      attribution.querySelector(
        'a[href="https://creativecommons.org/licenses/by/4.0/"]',
      ),
    ).toHaveTextContent("CC BY 4.0");
  });

  test("fits bounds around the stop and vehicles on first open", () => {
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle({ lat: 3.09, lon: 101.62 })]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    expect(L.latLngBounds).toHaveBeenCalledWith([
      [STOP.lat, STOP.lon],
      [3.09, 101.62],
    ]);
    expect(mapMock.fitBounds).toHaveBeenCalledWith(
      expect.objectContaining({
        points: [
          [STOP.lat, STOP.lon],
          [3.09, 101.62],
        ],
      }),
      expect.objectContaining({ padding: [32, 32], maxZoom: 16 }),
    );
  });

  test("renders an inert stop marker and accessible interactive vehicle markers", () => {
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle(), vehicle({ vehicleId: "V2", lat: 3.084 })]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    expect(L.marker).toHaveBeenCalledTimes(3);
    expect(markers[0].latlng).toEqual([STOP.lat, STOP.lon]);
    expect(markers[0].options.title).toBe(STOP.name);
    expect(markers[0].options.interactive).toBe(false);
    expect(markers[0].options.keyboard).toBe(false);
    expect(markers[1].latlng).toEqual([3.083, 101.613]);
    expect(markers[1].options.title).toContain("821");
    expect(markers[1].options.title).toContain("V1");
    expect(markers[1].options.interactive).toBe(true);
    expect(markers[1].options.keyboard).toBe(true);
    expect(markers[2].latlng).toEqual([3.084, 101.613]);
    expect(markers[2].options.title).toContain("V2");
    expect(layerMock.addTo).toHaveBeenCalledWith(mapMock);
    expect(markers.every((marker) => marker.addTo.mock.calls.length > 0)).toBe(
      true,
    );

    const icon = markers[1].options.icon as {
      iconSize: number[];
      iconAnchor: number[];
    };
    expect(icon.iconSize).toEqual([40, 40]);
    expect(icon.iconAnchor).toEqual([20, 20]);
  });

  test("rotates vehicle markers by bearing and uses contrast-safe route colours", () => {
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[
          vehicle({ bearing: 135 }),
          vehicle({
            vehicleId: "V2",
            bearing: null,
            routeColor: "FFFFFF",
            routeTextColor: "FFFFFF",
          }),
        ]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    const first = String(vi.mocked(L.divIcon).mock.calls[1][0]?.html);
    expect(first).toContain("rotate(135deg)");
    expect(first).toContain("background:#21618C;color:#FFFFFF");

    const second = String(vi.mocked(L.divIcon).mock.calls[2][0]?.html);
    expect(second).not.toContain("rotate(");
    expect(second).toContain("background:#FFFFFF;color:#14212B");
  });

  test("skips non-finite vehicle positions and bearings", () => {
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[
          vehicle({ vehicleId: "NAN", lat: Number.NaN }),
          vehicle({ vehicleId: "INF", lon: Number.POSITIVE_INFINITY }),
          vehicle({ vehicleId: "NANBEARING", bearing: Number.NaN }),
        ]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    expect(L.marker).toHaveBeenCalledTimes(2);
    expect(markers[0].options.title).toBe(STOP.name);
    expect(markers[1].options.title).toContain("NANBEARING");
    expect(markers[1].latlng).toEqual([3.083, 101.613]);
    expect(L.latLngBounds).toHaveBeenCalledWith([
      [STOP.lat, STOP.lon],
      [3.083, 101.613],
    ]);
    const icon = markers[1].options.icon as { html?: string };
    expect(String(icon.html)).not.toContain("rotate(");
  });

  test("removes a vehicle marker when its position becomes non-finite", () => {
    const { rerender } = render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle()]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );
    const marker = markers[1];

    rerender(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle({ lat: Number.NaN })]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    expect(layerMock.removeLayer).toHaveBeenCalledTimes(1);
    expect(layerMock.removeLayer).toHaveBeenCalledWith(marker);
    expect(L.marker).toHaveBeenCalledTimes(2);
  });

  test("shows the vehicle id and age in the popup", () => {
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle()]}
        serverTime={SERVER_TIME}
        elapsedSec={5}
      />,
    );

    const content = markers[1].popupContent;
    expect(typeof content).toBe("function");
    const html = (content as () => string)();
    expect(html).toContain("V1");
    expect(html).toContain("Reported 15 s ago");
  });

  test("escapes HTML in route labels and popup vehicle ids", () => {
    const maliciousRoute = '<img src=x onerror="alert(1)">';
    const maliciousId = "V\"1'2";
    render(
      <VehicleMap
        stop={STOP}
        vehicles={[
          vehicle({
            routeShortName: maliciousRoute,
            vehicleId: maliciousId,
          }),
        ]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    const icon = markers[1].options.icon as { html?: string };
    expect(String(icon.html)).not.toContain("<img");
    expect(String(icon.html)).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );

    const content = markers[1].popupContent;
    const html = (content as () => string)();
    expect(html).not.toContain(maliciousId);
    expect(html).toContain("V&quot;1&#39;2");
  });

  test("updates an open popup as elapsedSec ticks", () => {
    const vehicles = [vehicle()];
    const { rerender } = render(
      <VehicleMap
        stop={STOP}
        vehicles={vehicles}
        serverTime={SERVER_TIME}
        elapsedSec={5}
      />,
    );
    markers[1].popup.isOpen.mockReturnValue(true);

    rerender(
      <VehicleMap
        stop={STOP}
        vehicles={vehicles}
        serverTime={SERVER_TIME}
        elapsedSec={20}
      />,
    );

    expect(markers[1].popup.setContent).toHaveBeenCalledTimes(1);
    expect(markers[1].popup.setContent.mock.calls[0][0]).toContain(
      "Reported 30 s ago",
    );
    expect(L.marker).toHaveBeenCalledTimes(2);
    expect(L.map).toHaveBeenCalledTimes(1);
    expect(mapMock.fitBounds).toHaveBeenCalledTimes(1);
  });

  test("hides the tile pane when a tile fails to load", () => {
    const { container } = render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle()]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    tileHandlers.tileerror();

    expect(container.querySelector(".vehicle-map")).toHaveClass(
      "map-tiles-failed",
    );
  });

  test("reconciles markers by vehicle id without recreating the map", () => {
    const { rerender, unmount } = render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle(), vehicle({ vehicleId: "V2", lat: 3.084 })]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );
    expect(L.marker).toHaveBeenCalledTimes(3);
    const stopMarker = markers[0];
    const v1 = markers[1];
    const v2 = markers[2];
    v1.popup.isOpen.mockReturnValue(true);

    rerender(
      <VehicleMap
        stop={STOP}
        vehicles={[
          vehicle({ lat: 3.09, lon: 101.62, bearing: 180 }),
          vehicle({ vehicleId: "V3", lat: 3.085 }),
        ]}
        serverTime="2026-12-21T10:00:30.000Z"
        elapsedSec={0}
      />,
    );

    expect(L.map).toHaveBeenCalledTimes(1);
    expect(L.tileLayer).toHaveBeenCalledTimes(1);
    expect(mapMock.fitBounds).toHaveBeenCalledTimes(1);
    expect(L.marker).toHaveBeenCalledTimes(4);
    expect(layerMock.clearLayers).not.toHaveBeenCalled();
    expect(layerMock.removeLayer).toHaveBeenCalledTimes(1);
    expect(layerMock.removeLayer).toHaveBeenCalledWith(v2);
    expect(layerMock.removeLayer).not.toHaveBeenCalledWith(stopMarker);
    expect(layerMock.removeLayer).not.toHaveBeenCalledWith(v1);
    expect(markers[0]).toBe(stopMarker);
    expect(markers[1]).toBe(v1);
    expect(v1.setLatLng).toHaveBeenCalledWith([3.09, 101.62]);
    expect(v1.setIcon).toHaveBeenCalledTimes(1);
    const updatedIcon = v1.setIcon.mock.calls[0][0] as { html?: string };
    expect(String(updatedIcon.html)).toContain("rotate(180deg)");
    expect(v1.popup.setContent).toHaveBeenCalledTimes(1);
    expect(v1.popup.setContent.mock.calls[0][0]).toContain("Reported 40 s ago");
    expect(v1.popup.setContent.mock.calls[0][0]).toContain("V1");
    expect(markers[3].options.title).toContain("V3");
    expect(markers[3].latlng).toEqual([3.085, 101.613]);

    unmount();
    expect(mapMock.remove).toHaveBeenCalledTimes(1);
  });

  test("keeps the stop marker when every vehicle disappears", () => {
    const { rerender } = render(
      <VehicleMap
        stop={STOP}
        vehicles={[vehicle()]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );
    const stopMarker = markers[0];
    const vehicleMarker = markers[1];

    rerender(
      <VehicleMap
        stop={STOP}
        vehicles={[]}
        serverTime={SERVER_TIME}
        elapsedSec={0}
      />,
    );

    expect(L.marker).toHaveBeenCalledTimes(2);
    expect(layerMock.removeLayer).toHaveBeenCalledTimes(1);
    expect(layerMock.removeLayer).toHaveBeenCalledWith(vehicleMarker);
    expect(layerMock.removeLayer).not.toHaveBeenCalledWith(stopMarker);
  });
});
