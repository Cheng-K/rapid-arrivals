import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  MODE_LABELS,
  ModeGlyph,
  RailLineIcon,
  RouteBadge,
  railLineIconSrc,
} from "../components/RouteBadge.tsx";
import { routeDetailQueryOptions } from "../queries.ts";
import type { LinePattern } from "../types.ts";

function patternLabel(pattern: LinePattern, distinctDirections: boolean) {
  if (distinctDirections) {
    return pattern.headsign || `${pattern.stops.length} stops`;
  }

  return `${pattern.stops.length} stops`;
}

function patternLabels(
  patterns: LinePattern[],
  distinctDirections: boolean,
): string[] {
  const labels = patterns.map((pattern) =>
    patternLabel(pattern, distinctDirections),
  );
  const totals = new Map<string, number>();
  for (const label of labels) {
    totals.set(label, (totals.get(label) ?? 0) + 1);
  }
  const seen = new Map<string, number>();

  return labels.map((label) => {
    if (totals.get(label) === 1) return label;
    const index = seen.get(label) ?? 0;
    seen.set(label, index + 1);

    return `${label} ${String.fromCharCode(65 + index)}`;
  });
}

export function LineDetail({ lineId }: { lineId: string }) {
  const query = useQuery(routeDetailQueryOptions(lineId));
  const [selectedIndex, setSelectedIndex] = useState(0);
  const data = query.data;
  const lineIconSrc = data ? railLineIconSrc(data.route) : undefined;
  const patterns = data?.patterns ?? [];
  const activeIndex = selectedIndex < patterns.length ? selectedIndex : 0;
  const selectedPattern = patterns[activeIndex];
  const distinctDirections =
    new Set(patterns.map((pattern) => pattern.directionId)).size > 1;
  const labels = patternLabels(patterns, distinctDirections);

  return (
    <main className="screen" id="main">
      <a className="back-link" href="#/lines">
        ← All lines
      </a>

      {!data && query.isError ? (
        <div className="notice">
          <h1 className="notice-title">Could not load line.</h1>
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
          <span className="visually-hidden">Loading line</span>
        </div>
      ) : (
        <>
          <header className="line-header">
            <div className="line-kicker">
              {lineIconSrc ? (
                <>
                  <RailLineIcon src={lineIconSrc} size={28} />
                  <span className="mode-label">
                    {MODE_LABELS[data.route.mode]}
                  </span>
                </>
              ) : (
                <>
                  <ModeGlyph mode={data.route.mode} size={28} />
                  <span className="mode-label">
                    {MODE_LABELS[data.route.mode]}
                  </span>
                  <RouteBadge route={data.route} />
                </>
              )}
            </div>
            <h1 className="line-title">
              {data.route.longName || data.route.shortName}
            </h1>
            <span className="line-meta">{data.route.stopCount} stops</span>
          </header>

          {patterns.length === 0 ? (
            <p className="hint">No stop sequence available for this line.</p>
          ) : (
            <>
              {patterns.length > 1 && (
                <div
                  className="pattern-tabs"
                  role="group"
                  aria-label="Route patterns"
                >
                  {patterns.map((pattern, index) => (
                    <button
                      className="pattern-tab"
                      key={`${pattern.directionId}-${index}`}
                      type="button"
                      aria-pressed={index === activeIndex}
                      onClick={() => setSelectedIndex(index)}
                    >
                      {labels[index]}
                    </button>
                  ))}
                </div>
              )}

              {selectedPattern && (
                <section className="pattern-panel" aria-label="Stops">
                  <header className="pattern-header">
                    <h2 className="pattern-heading">
                      {selectedPattern.headsign}
                    </h2>
                    <span className="pattern-meta">
                      {selectedPattern.stops.length} stops
                    </span>
                    {selectedPattern.loop && selectedPattern.stops[0] && (
                      <p className="pattern-loop">
                        Loop · returns to {selectedPattern.stops[0].name}
                      </p>
                    )}
                  </header>

                  {selectedPattern.stops.length === 0 ? (
                    <p className="hint">No stops listed for this pattern.</p>
                  ) : (
                    <ol className="stop-sequence" role="list">
                      {selectedPattern.stops.map((stop) => (
                        <li key={`${stop.sequence}-${stop.id}`}>
                          <a
                            className="stop-sequence-row"
                            href={`#/stop/${encodeURIComponent(stop.id)}`}
                          >
                            <span className="stop-seq">{stop.sequence}</span>{" "}
                            <span className="stop-name">{stop.name}</span>
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
