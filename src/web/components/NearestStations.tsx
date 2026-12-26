import { useQueries, useQueryClient } from "@tanstack/react-query";
import { FaLocationCrosshairs } from "react-icons/fa6";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSecondsSince } from "../hooks.ts";
import { nearStopsQueryOptions } from "../queries.ts";
import type { Stop } from "../types.ts";
import { StopCard } from "./StopCard.tsx";

const COLLAPSED_KEY = "rapid-arrivals:nearest-collapsed";
const NEAREST_STALE_AFTER_MS = 5 * 60_000;
const GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 0,
};
const KINDS = ["rail", "bus"] as const;

interface Coords {
  lat: number;
  lon: number;
}

export function NearestStations() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);
  const [fixedAt, setFixedAt] = useState<number | null>(null);
  const [geoError, setGeoError] = useState<"denied" | "timeout" | "other" | null>(
    null,
  );
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const latestFix = useRef(0);
  const queryClient = useQueryClient();

  const locate = useCallback(() => {
    const geolocation = navigator.geolocation;
    if (!geolocation) return;

    setLocating(true);
    setGeoError(null);
    const fix = ++latestFix.current;
    geolocation.getCurrentPosition(
      (position) => {
        if (fix !== latestFix.current) return;
        setCoords({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
        setFixedAt(Date.now());
        void queryClient.invalidateQueries({ queryKey: ["stops", "near"] });
        setLocating(false);
      },
      (error) => {
        if (fix !== latestFix.current) return;
        setGeoError(
          error.code === 1
            ? "denied"
            : error.code === 3
              ? "timeout"
              : "other",
        );
        setLocating(false);
      },
      GEO_OPTIONS,
    );
  }, [queryClient]);

  useEffect(() => {
    if (collapsed) return;

    let active = true;
    const queryPermissions = async () => {
      if (!navigator.permissions?.query) return;

      try {
        const result = await navigator.permissions.query({
          name: "geolocation",
        });
        if (!active) return;
        setPermission(result.state);
        if (result.state === "granted") locate();
      } catch {
        // Permissions API unavailable; wait for the button.
      }
    };

    void queryPermissions();
    return () => {
      active = false;
    };
  }, [collapsed, locate]);

  const ageSec = useSecondsSince(fixedAt);
  const queries = useQueries({
    queries: KINDS.map((kind) => ({
      ...nearStopsQueryOptions(coords?.lat ?? 0, coords?.lon ?? 0, kind),
      enabled: coords !== null,
    })),
  });
  const railResults = coords ? queries[0].data?.stops ?? [] : [];
  const busResults = coords ? queries[1].data?.stops ?? [] : [];
  const seen = new Set(railResults.map((stop) => stop.id));
  const stops: { stop: Stop; kind: "rail" | "bus" }[] = [
    ...railResults.map((stop) => ({ stop, kind: "rail" as const })),
    ...busResults
      .filter((stop) => !seen.has(stop.id))
      .map((stop) => ({ stop, kind: "bus" as const })),
  ];
  const queryFailed = coords !== null && queries.some((query) => query.isError);
  const noResultsFailure =
    queryFailed && railResults.length === 0 && busResults.length === 0;
  const stale =
    fixedAt === null ||
    locating ||
    geoError !== null ||
    queryFailed ||
    ageSec * 1000 >= NEAREST_STALE_AFTER_MS;
  const noGeolocation = typeof navigator !== "undefined" && !navigator.geolocation;

  const permissionDenied = geoError === "denied" || permission === "denied";
  const hint = permissionDenied
    ? "Location permission is blocked. Allow location access in your browser settings."
    : geoError
      ? "Could not get your location. Try again."
      : noGeolocation
        ? "Location is unavailable in this browser."
        : coords === null && !locating && permission !== "granted"
          ? "Tap the location button to find stops near you"
          : queryFailed
            ? "Could not load nearest stops."
            : null;

  const toggle = () => {
    setCollapsed((current) => {
      const next = !current;
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <section className="nearest-stations" aria-labelledby="nearest-title">
      <div className="nearest-header">
        <button
          className="nearest-toggle"
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls="nearest-body"
        >
          <span
            className={`nearest-dot ${stale ? "nearest-dot-stale" : "nearest-dot-current"}`}
          >
            <span className="visually-hidden">
              {stale ? "Location stale" : "Location current"}
            </span>
          </span>
          <span className="nearest-title" id="nearest-title">
            Nearest station
          </span>
          <svg
            className={`nearest-chevron ${collapsed ? "nearest-chevron-collapsed" : ""}`}
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M3 10l5-5 5 5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        </button>
        {!collapsed && (
          <button
            className="icon-button"
            type="button"
            onClick={locate}
            disabled={locating || noGeolocation}
            aria-label={locating ? "Finding your location" : "Find nearest stops"}
            aria-busy={locating}
          >
            <FaLocationCrosshairs aria-hidden="true" />
          </button>
        )}
      </div>

      {!collapsed && (
        <div id="nearest-body" className="nearest-body">
          {hint && <p className="hint nearest-hint">{hint}</p>}
          {noResultsFailure ? (
            <div className="notice" role="status" aria-label="Nearest station">
              <p className="notice-title">Could not find nearest stops.</p>
              <p className="notice-body">
                Check your connection and try again.
              </p>
              <button
                className="button"
                type="button"
                onClick={() => {
                  for (const query of queries) void query.refetch();
                }}
              >
                Retry
              </button>
            </div>
          ) : (queries[0].isPending || queries[1].isPending) && coords !== null && !queryFailed ? (
            <div className="stop-stack" aria-busy="true">
              <div className="stop-card stop-card-loading">
                <div className="skeleton skeleton-title" />
                <div className="skeleton skeleton-row" />
                <div className="skeleton skeleton-row" />
                <span className="visually-hidden">Loading nearest stops</span>
              </div>
            </div>
          ) : (
            <div className="stop-stack">
              {stops.map(({ stop, kind }) => (
                <StopCard
                  key={stop.id}
                  stopId={stop.id}
                  distanceM={stop.distanceM}
                  lead={kind === "rail"}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function readCollapsed(): boolean {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY);
    if (!raw) return false;

    return JSON.parse(raw) === true;
  } catch {
    return false;
  }
}
