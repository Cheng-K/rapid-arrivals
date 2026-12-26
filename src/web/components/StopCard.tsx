import { useFavourites } from "../favourites.tsx";
import { formatAgo, formatDistance } from "../format.ts";
import { useArrivals } from "../queries.ts";
import { ArrivalRow } from "./ArrivalRow.tsx";
import { FavouriteButton } from "./FavouriteButton.tsx";

interface Props {
  stopId: string;
  lead?: boolean;
  distanceM?: number;
}

export function StopCard({ stopId, lead = false, distanceM }: Props) {
  const { query, elapsedSec } = useArrivals(stopId);
  const { isFavourite, toggleFavourite } = useFavourites();
  const data = query.data;

  if (!data && query.isError) {
    return (
      <section className="stop-card stop-card-notice" aria-busy="false">
        <h2 className="notice-title">Could not load arrivals.</h2>
        <p className="notice-body">Check your connection, then try again.</p>
        <button
          className="button"
          type="button"
          onClick={() => void query.refetch()}
        >
          Retry
        </button>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="stop-card stop-card-loading" aria-busy="true">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-row" />
        <div className="skeleton skeleton-row" />
        <span className="visually-hidden">Loading arrivals</span>
      </section>
    );
  }

  const headingId = `stop-${stopId}`;

  return (
    <section className="stop-card" aria-labelledby={headingId}>
      <header className="card-header">
        <div className="card-heading">
          <h2 className="card-title" id={headingId}>
            <a href={`#/stop/${encodeURIComponent(stopId)}`}>
              {data.stop.name}
            </a>
          </h2>
          <span className="card-age">Updated {formatAgo(elapsedSec)}</span>
          {distanceM !== undefined && (
            <span className="card-distance">
              {formatDistance(distanceM)} away
            </span>
          )}
        </div>
        <FavouriteButton
          stopName={data.stop.name}
          favourite={isFavourite(stopId)}
          onToggle={() => toggleFavourite(stopId)}
        />
      </header>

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
        <div className="arrival-list">
          {data.arrivals.map((row, index) => (
            <ArrivalRow
              key={`${row.routeId}|${row.directionId}`}
              row={row}
              elapsedSec={elapsedSec}
              lead={lead && index === 0}
            />
          ))}
        </div>
      )}
    </section>
  );
}
