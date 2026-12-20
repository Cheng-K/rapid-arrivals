import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { StopCard } from "../components/StopCard.tsx";
import { useFavourites } from "../favourites.tsx";
import { useDebouncedValue } from "../hooks.ts";
import { SEARCH_DEBOUNCE_MS, searchQueryOptions } from "../queries.ts";

export function Home() {
  const { favourites, isFavourite, toggleFavourite } = useFavourites();
  const [text, setText] = useState("");
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const searching = debounced.length > 0;
  const query = useQuery(searchQueryOptions(debounced));

  return (
    <main className="screen" id="main">
      <h1 className="visually-hidden">
        {searching ? "Search stops" : "Pinned stops"}
      </h1>
      <div className="field">
        <label className="visually-hidden" htmlFor="home-stop-search">
          Search stops
        </label>
        <input
          id="home-stop-search"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search stops by name or location"
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>

      {searching ? (
        query.isPending ? (
          <p className="hint" role="status">
            Searching…
          </p>
        ) : query.isError ? (
          <div className="notice">
            <p className="notice-title">Search failed.</p>
            <p className="notice-body">
              Check your connection and try again.
            </p>
            <button
              className="button"
              type="button"
              onClick={() => void query.refetch()}
            >
              Retry
            </button>
          </div>
        ) : query.data.stops.length === 0 ? (
          <p className="hint">No stops match “{debounced}”.</p>
        ) : (
          <ul className="search-results">
            {query.data.stops.map((stop) => {
              const pinned = isFavourite(stop.id);

              return (
                <li className="search-result" key={stop.id}>
                  <div className="result-text">
                    <a
                      className="result-name"
                      href={`#/stop/${encodeURIComponent(stop.id)}`}
                    >
                      {stop.name}
                    </a>
                    <span className="result-code">{stop.code}</span>
                  </div>
                  <button
                    className={pinned ? "button button-quiet" : "button"}
                    type="button"
                    aria-label={`${pinned ? "Unpin" : "Pin"} ${stop.name}`}
                    onClick={() => toggleFavourite(stop.id)}
                  >
                    {pinned ? "Unpin" : "Pin"}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : favourites.length === 0 ? (
        <section className="empty-home">
          <h2 className="empty-title">No stops pinned yet.</h2>
          <p className="empty-body">
            Pin the stops you wait at and their next arrivals show here.
          </p>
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
