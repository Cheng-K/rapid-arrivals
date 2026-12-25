import { lazy, Suspense, useEffect, useState } from "react";
import { FaChevronDown } from "react-icons/fa6";
import { ArrivalRow } from "../components/ArrivalRow.tsx";
import { FavouriteButton } from "../components/FavouriteButton.tsx";
import { RefreshButton } from "../components/RefreshButton.tsx";
import { useFavourites } from "../favourites.tsx";
import { formatAgo } from "../format.ts";
import { useArrivals, useRefreshArrivals } from "../queries.ts";

const VehicleMap = lazy(() =>
  import("../components/VehicleMap.tsx").then((module) => ({
    default: module.VehicleMap,
  })),
);

export function StopDetail({ stopId }: { stopId: string }) {
  const { query, elapsedSec } = useArrivals(stopId);
  const { refreshing, refresh } = useRefreshArrivals([stopId]);
  const { isFavourite, toggleFavourite } = useFavourites();
  const [mapStopId, setMapStopId] = useState<string | null>(null);
  const data = query.data;
  const favourite = isFavourite(stopId);
  const vehicles = data?.vehicles ?? [];
  const hasVehicleMap =
    Number.isFinite(data?.stop.lat) &&
    Number.isFinite(data?.stop.lon) &&
    vehicles.length > 0;
  const showMap = hasVehicleMap && mapStopId === stopId;

  useEffect(() => {
    if (!hasVehicleMap) setMapStopId(null);
  }, [hasVehicleMap]);

  return (
    <main className="screen" id="main">
      <a className="back-link" href="#/">
        ← Favourite stops
      </a>

      {!data && query.isError ? (
        <div className="notice">
          <h1 className="notice-title">Could not load arrivals.</h1>
          <p className="notice-body">Check your connection, then try again.</p>
          <button
            className="button"
            type="button"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </div>
      ) : !data ? (
        <div className="stop-card stop-card-loading" aria-busy="true">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-row" />
          <div className="skeleton skeleton-row" />
          <span className="visually-hidden">Loading arrivals</span>
        </div>
      ) : (
        <>
          <header className="detail-header">
            <div className="card-heading">
              <h1 className="stop-title">{data.stop.name}</h1>
              <span className="card-age">Updated {formatAgo(elapsedSec)}</span>
            </div>
            <div className="detail-actions">
              <RefreshButton
                refreshing={refreshing}
                label={`Refresh arrivals at ${data.stop.name}`}
                onClick={() => void refresh()}
              />
              <FavouriteButton
                stopName={data.stop.name}
                favourite={favourite}
                onToggle={() => toggleFavourite(stopId)}
              />
            </div>
          </header>

          {data.stop.fareSupported === true && (
            <a
              className="fare-entry-link"
              href={`#/fare?from=${encodeURIComponent(data.stop.id)}`}
            >
              Check fare from this stop →
            </a>
          )}

          {query.isError && (
            <p className="stale-note">
              Could not refresh; showing last known arrivals.
            </p>
          )}

          {data.arrivals.length === 0 ? (
            <p className="empty-note">
              No upcoming arrivals reported for this stop.
            </p>
          ) : (
            <section className="stop-card" aria-label="Upcoming arrivals">
              <div className="arrival-list">
                {data.arrivals.map((row, index) => (
                  <ArrivalRow
                    key={`${row.routeId}|${row.directionId}`}
                    row={row}
                    elapsedSec={elapsedSec}
                    lead={index === 0}
                  />
                ))}
              </div>
            </section>
          )}

          {hasVehicleMap && (
            <section
              className="vehicle-map-section"
              aria-label="Live bus positions"
            >
              <button
                type="button"
                className="vehicle-map-toggle"
                aria-expanded={showMap}
                aria-controls="live-bus-map"
                onClick={() => setMapStopId(showMap ? null : stopId)}
              >
                <span>
                  {showMap ? "Hide" : "Show"} live buses · {vehicles.length}{" "}
                  nearby
                </span>
                <FaChevronDown
                  className={
                    showMap
                      ? "map-toggle-chevron map-toggle-chevron-open"
                      : "map-toggle-chevron"
                  }
                  aria-hidden="true"
                  focusable="false"
                />
              </button>
              <div id="live-bus-map">
                {showMap && (
                  <Suspense
                    fallback={
                      <div
                        className="vehicle-map vehicle-map-loading"
                        aria-hidden="true"
                      />
                    }
                  >
                    <VehicleMap
                      stop={data.stop}
                      vehicles={vehicles}
                      serverTime={data.serverTime}
                      elapsedSec={elapsedSec}
                    />
                  </Suspense>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
