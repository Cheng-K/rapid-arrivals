import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FavouriteButton } from "../components/FavouriteButton.tsx";
import { NearestStations } from "../components/NearestStations.tsx";
import { RefreshButton } from "../components/RefreshButton.tsx";
import { StopCard } from "../components/StopCard.tsx";
import { StopRoutes } from "../components/StopRoutes.tsx";
import { useFavourites } from "../favourites.tsx";
import { useDebouncedValue } from "../hooks.ts";
import {
  SEARCH_DEBOUNCE_MS,
  searchQueryOptions,
  useRefreshArrivals,
} from "../queries.ts";

export function Home() {
  const { favourites, isFavourite, toggleFavourite } = useFavourites();
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const searching = text.trim().length > 0;
  const query = useQuery(searchQueryOptions(debounced));
  const { refreshing, refresh } = useRefreshArrivals(favourites);

  return (
    <main className="screen" id="main">
      {searching && <h1 className="visually-hidden">Search stops</h1>}
      <div className="field search-field">
        <label className="visually-hidden" htmlFor="home-stop-search">
          Search stops
        </label>
        <input
          ref={inputRef}
          id="home-stop-search"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search stops by name or location"
          autoComplete="off"
          enterKeyHint="search"
        />
        {text.length > 0 && (
          <button
            className="icon-button search-clear"
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              inputRef.current?.focus();
            }}
          >
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M3 3l10 10M13 3L3 13"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>

      {!searching && <NearestStations />}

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
            {query.data.stops.map((stop) => (
              <li className="search-result" key={stop.id}>
                <div className="result-text">
                  <a
                    className="result-name"
                    href={`#/stop/${encodeURIComponent(stop.id)}`}
                  >
                    {stop.name}
                  </a>
                  {stop.code && (
                    <span className="result-code">{stop.code}</span>
                  )}
                  <StopRoutes routes={stop.routes} />
                </div>
                <FavouriteButton
                  stopName={stop.name}
                  favourite={isFavourite(stop.id)}
                  onToggle={() => toggleFavourite(stop.id)}
                />
              </li>
            ))}
          </ul>
        )
      ) : favourites.length === 0 ? (
        <>
          <h1 className="visually-hidden">Favourite stops</h1>
          <section className="empty-home">
            <h2 className="empty-title">No favourite stops yet.</h2>
            <p className="empty-body">
              Add the stops you wait at and their next arrivals show here.
            </p>
          </section>
        </>
      ) : (
        <>
          <div className="home-toolbar">
            <h1 className="home-heading">Favourite stops</h1>
            <RefreshButton
              refreshing={refreshing}
              label="Refresh favourite stops"
              onClick={() => void refresh()}
            />
          </div>
          <div className="stop-stack">
            {favourites.map((stopId, index) => (
              <StopCard key={stopId} stopId={stopId} lead={index === 0} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
