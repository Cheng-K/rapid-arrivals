import { useFavourites } from "../favourites.tsx";
import { formatAgo } from "../format.ts";
import { useArrivals } from "../queries.ts";
import { ArrivalRow } from "./ArrivalRow.tsx";

interface Props {
  stopId: string;
  lead?: boolean;
}

export function StopCard({ stopId, lead = false }: Props) {
  const { query, elapsedSec } = useArrivals(stopId);
  const { toggleFavourite } = useFavourites();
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
        <h2 className="card-title" id={headingId}>
          <a href={`#/stop/${encodeURIComponent(stopId)}`}>
            {data.stop.name}
          </a>
        </h2>
        <div className="card-tools">
          <span className="card-age">Updated {formatAgo(elapsedSec)}</span>
          <button
            className="text-button"
            type="button"
            aria-label={`Unpin ${data.stop.name}`}
            onClick={() => toggleFavourite(stopId)}
          >
            Unpin
          </button>
        </div>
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
