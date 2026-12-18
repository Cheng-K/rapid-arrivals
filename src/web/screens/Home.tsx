import { StopCard } from "../components/StopCard.tsx";
import { useFavourites } from "../favourites.tsx";

export function Home() {
  const { favourites } = useFavourites();

  return (
    <main className="screen" id="main">
      <h1 className="visually-hidden">Pinned stops</h1>
      {favourites.length === 0 ? (
        <section className="empty-home">
          <h2 className="empty-title">No stops pinned yet.</h2>
          <p className="empty-body">
            Pin the stops you wait at and their next arrivals show here.
          </p>
          <a className="primary-link" href="#/search">
            Search stops
          </a>
        </section>
      ) : (
        <div className="stop-stack">
          {favourites.map((stopId, index) => (
            <StopCard key={stopId} stopId={stopId} lead={index === 0} />
          ))}
        </div>
      )}
    </main>
  );
}
