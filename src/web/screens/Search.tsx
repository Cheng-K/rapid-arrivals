import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useFavourites } from "../favourites.tsx";
import { useDebouncedValue } from "../hooks.ts";
import { SEARCH_DEBOUNCE_MS, searchQueryOptions } from "../queries.ts";

export function Search() {
  const [text, setText] = useState("");
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const query = useQuery(searchQueryOptions(debounced));
  const { isFavourite, toggleFavourite } = useFavourites();

  return (
    <main className="screen" id="main">
      <h1 className="screen-title">Search stops</h1>
      <div className="field">
        <label className="visually-hidden" htmlFor="stop-search">
          Search stops
        </label>
        <input
          id="stop-search"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Stop name or code"
          autoComplete="off"
          enterKeyHint="search"
        />
      </div>

      {debounced.length === 0 ? (
        <p className="hint">
          Type a stop name or code, like “Setia Jaya” or “PJ785”.
        </p>
      ) : query.isPending ? (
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
      )}
    </main>
  );
}
