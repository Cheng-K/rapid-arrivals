import "leaflet/dist/leaflet.css";
import * as L from "leaflet";
import { useEffect, useRef } from "react";
import { blockColors, formatAgo } from "../format.ts";
import type { Vehicle } from "../types.ts";

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Data by <a href="https://data.gov.my">data.gov.my</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';

interface VehicleMapProps {
  stop: { id: string; name: string; lat: number; lon: number };
  vehicles: Vehicle[];
  serverTime: string;
  elapsedSec: number;
}

interface VehicleMarker {
  marker: L.Marker;
  vehicle: Vehicle;
}

export function VehicleMap({
  stop,
  vehicles,
  serverTime,
  elapsedSec,
}: VehicleMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef(new Map<string, VehicleMarker>());
  const elapsedRef = useRef(elapsedSec);
  elapsedRef.current = elapsedSec;
  const serverTimeMsRef = useRef(Date.parse(serverTime));
  serverTimeMsRef.current = Date.parse(serverTime);

  const popupHtml = (vehicle: Vehicle) => {
    const ageSec = Math.max(
      0,
      Math.floor(
        (serverTimeMsRef.current - Date.parse(vehicle.reportedAt)) / 1000,
      ) + elapsedRef.current,
    );
    return `<div class="vehicle-popup"><strong class="vehicle-popup-id">${escapeHtml(vehicle.vehicleId)}</strong><span class="vehicle-popup-age">Reported ${formatAgo(ageSec)}</span></div>`;
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, { attributionControl: false });
    L.control.attribution({ prefix: false }).addTo(map);
    const tiles = L.tileLayer(OSM_TILES, {
      attribution: TILE_ATTRIBUTION,
    }).addTo(map);
    tiles.on("tileerror", () =>
      map.getContainer().classList.add("map-tiles-failed"),
    );
    const layer = L.layerGroup().addTo(map);
    layerRef.current = layer;

    // One map per mount: pan and zoom must survive data refetches.
    map.fitBounds(
      L.latLngBounds([
        [stop.lat, stop.lon],
        ...vehicles
          .filter(hasFinitePosition)
          .map((vehicle): [number, number] => [vehicle.lat, vehicle.lon]),
      ]),
      { padding: [32, 32], maxZoom: 16 },
    );

    L.marker([stop.lat, stop.lon], {
      icon: L.divIcon({
        className: "stop-marker-icon",
        html: '<span class="map-stop-pin" aria-hidden="true"></span>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
      title: stop.name,
      alt: stop.name,
      interactive: false,
      keyboard: false,
    }).addTo(layer);

    return () => {
      map.remove();
      layerRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const nextMarkers = new Map<string, VehicleMarker>();

    for (const vehicle of vehicles) {
      if (!hasFinitePosition(vehicle)) continue;

      const existing = markersRef.current.get(vehicle.vehicleId);
      if (existing) {
        existing.vehicle = vehicle;
        existing.marker.setLatLng([vehicle.lat, vehicle.lon]);
        existing.marker.setIcon(vehicleIcon(vehicle));
        const popup = existing.marker.getPopup();
        if (popup?.isOpen()) popup.setContent(popupHtml(vehicle));
        nextMarkers.set(vehicle.vehicleId, existing);
        continue;
      }

      const label = `${vehicle.routeShortName} · ${vehicle.vehicleId}`;
      const marker = L.marker([vehicle.lat, vehicle.lon], {
        icon: vehicleIcon(vehicle),
        title: label,
        alt: label,
        interactive: true,
        keyboard: true,
      });
      const entry: VehicleMarker = { marker, vehicle };
      marker.bindPopup(() => popupHtml(entry.vehicle));
      marker.addTo(layer);
      nextMarkers.set(vehicle.vehicleId, entry);
    }

    for (const [id, entry] of markersRef.current) {
      if (!nextMarkers.has(id)) layer.removeLayer(entry.marker);
    }

    markersRef.current = nextMarkers;
  }, [vehicles, serverTime]);

  useEffect(() => {
    for (const { marker, vehicle } of markersRef.current.values()) {
      const popup = marker.getPopup();
      if (popup?.isOpen()) popup.setContent(popupHtml(vehicle));
    }
  }, [elapsedSec]);

  return <div ref={containerRef} className="vehicle-map" />;
}

function vehicleIcon(vehicle: Vehicle): L.DivIcon {
  const colors = blockColors(vehicle.routeColor, vehicle.routeTextColor);
  const rotation = Number.isFinite(vehicle.bearing)
    ? `transform:rotate(${vehicle.bearing}deg);`
    : "";

  return L.divIcon({
    className: "vehicle-marker-icon",
    html: `<span class="vehicle-marker" style="${rotation}"><span class="map-route-badge" style="background:${colors.background};color:${colors.color}">${escapeHtml(vehicle.routeShortName)}</span></span>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -12],
  });
}

function hasFinitePosition(vehicle: Vehicle): boolean {
  return Number.isFinite(vehicle.lat) && Number.isFinite(vehicle.lon);
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  return value.replace(/[&<>"']/g, (char) => entities[char]);
}
