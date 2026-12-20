import { ArrivalRow } from "../components/ArrivalRow.tsx";
import { useFavourites } from "../favourites.tsx";
import { formatAgo } from "../format.ts";
import { useArrivals } from "../queries.ts";

export function StopDetail({ stopId }: { stopId: string }) {
  const { query, elapsedSec } = useArrivals(stopId);
  const { isFavourite, toggleFavourite } = useFavourites();
  const data = query.data;
  const pinned = isFavourite(stopId);

  return (
    <main className="screen" id="main">
      <a className="back-link" href="#/">
        ← Pinned stops
      </a>

      {!data && query.isError ? (
        <div className="notice">
          <h1 className="notice-title">Could not load arrivals.</h1>
          <p className="notice-body">
            Check your connection, then try again.
          </p>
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
            <h1 className="stop-title">{data.stop.name}</h1>
            <div className="detail-tools">
              <span className="card-age">Updated {formatAgo(elapsedSec)}</span>
              <button
                className={pinned ? "button button-quiet" : "button"}
                type="button"
                aria-label={`${pinned ? "Unpin" : "Pin"} ${data.stop.name}`}
                onClick={() => toggleFavourite(stopId)}
              >
                {pinned ? "Unpin" : "Pin"}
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
        </>
      )}
    </main>
  );
}
