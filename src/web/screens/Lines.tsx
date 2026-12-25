import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  MODE_LABELS,
  RailLineIcon,
  RouteBadge,
  lineAriaLabel,
  lineHref,
  railLineIconSrc,
} from "../components/RouteBadge.tsx";
import { useDebouncedValue } from "../hooks.ts";
import { SEARCH_DEBOUNCE_MS, routesQueryOptions } from "../queries.ts";
import type { RouteListItem, RouteMode } from "../types.ts";

const MODE_ORDER: RouteMode[] = ["lrt", "mrt", "mrl", "brt", "bus"];

const MODE_CHIPS: { label: string; mode?: RouteMode }[] = [
  { label: "All" },
  { label: "LRT", mode: "lrt" },
  { label: "MRT", mode: "mrt" },
  { label: "Monorail", mode: "mrl" },
  { label: "BRT", mode: "brt" },
  { label: "Bus", mode: "bus" },
];

function groupRoutes(routes: RouteListItem[]) {
  return MODE_ORDER.map((mode) => ({
    mode,
    routes: routes.filter((route) => route.mode === mode),
  })).filter((group) => group.routes.length > 0);
}

export function Lines() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<RouteMode | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);
  const query = useQuery(routesQueryOptions(debounced, mode));

  return (
    <main className="screen" id="main">
      <h1 className="screen-title">Lines</h1>
      <div className="field search-field">
        <label className="visually-hidden" htmlFor="lines-search">
          Search lines
        </label>
        <input
          ref={inputRef}
          id="lines-search"
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search lines by number or name"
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

      <div className="mode-chips" role="group" aria-label="Filter by mode">
        {MODE_CHIPS.map((chip) => (
          <button
            className="mode-chip"
            key={chip.label}
            type="button"
            aria-pressed={mode === chip.mode}
            onClick={() => setMode(chip.mode)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <p className="hint" role="status">
          Loading lines…
        </p>
      ) : query.isError ? (
        <div className="notice">
          <p className="notice-title">Could not load lines.</p>
          <p className="notice-body">Check your connection and try again.</p>
          <button
            className="button"
            type="button"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </div>
      ) : query.data.routes.length === 0 ? (
        <p className="hint">
          {debounced
            ? `No lines match “${debounced}”.`
            : mode
              ? "No lines in this mode."
              : "No lines."}
        </p>
      ) : (
        groupRoutes(query.data.routes).map(({ mode: groupMode, routes }) => (
          <section
            className="line-group"
            key={groupMode}
            aria-labelledby={`lines-${groupMode}`}
          >
            <h2 className="line-group-title" id={`lines-${groupMode}`}>
              {MODE_LABELS[groupMode]}{" "}
              <span className="line-group-count">{routes.length}</span>
            </h2>
            <ul className="line-list" role="list">
              {routes.map((route) => {
                const iconSrc = railLineIconSrc(route);

                return (
                  <li key={route.id}>
                    <a
                      className="line-row"
                      href={lineHref(route.id)}
                      aria-label={lineAriaLabel(route)}
                    >
                      {iconSrc ? (
                        <RailLineIcon src={iconSrc} size={28} />
                      ) : (
                        <RouteBadge route={route} />
                      )}
                      <span className="line-row-text">
                        <span className="line-row-name">
                          {route.longName || route.shortName}
                        </span>
                        <span className="line-row-meta">
                          {route.stopCount} stops
                        </span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
