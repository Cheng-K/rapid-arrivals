import {
  blockColors,
  formatAge,
  formatAgo,
  formatCountdown,
  formatHeadway,
  isLastKnown,
} from "../format.ts";
import type { Arrival } from "../types.ts";

interface Props {
  row: Arrival;
  elapsedSec: number;
  lead?: boolean;
}

export function ArrivalRow({ row, elapsedSec, lead = false }: Props) {
  const headway = row.provenance === "scheduled_headway";
  const lastKnown = isLastKnown(elapsedSec);
  const remaining = Math.max(0, (row.etaSec ?? 0) - elapsedSec);
  const age = row.ageSec === null ? null : Math.max(0, row.ageSec + elapsedSec);

  return (
    <article
      className={lead ? "arrival-row arrival-row-lead" : "arrival-row"}
      data-provenance={row.provenance}
    >
      <span
        className="route-block"
        style={blockColors(row.routeColor, row.routeTextColor)}
      >
        {row.routeShortName}
      </span>
      <div className="row-main">
        <div className="row-top">
          <span className="headsign">{row.headsign}</span>
          <span className="leader" aria-hidden="true" />
          {lastKnown ? (
            <span className="row-last-known">
              Last known {formatAgo(elapsedSec)}
            </span>
          ) : headway ? (
            <span className="row-window">
              {row.windowStart}–{row.windowEnd}
            </span>
          ) : (
            <span className="countdown" role="timer" aria-live="off">
              {formatCountdown(remaining)}
            </span>
          )}
        </div>
        <div className="row-meta">
          {lastKnown ? (
            <span className="plate plate-last-known">LAST KNOWN</span>
          ) : (
            <>
              <ProvenancePlate row={row} />
              {age !== null && (
                <span className="row-age">{formatAge(age)}</span>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function ProvenancePlate({ row }: { row: Arrival }) {
  const kind =
    row.provenance === "scheduled_headway" ? "headway" : row.provenance;
  const label =
    row.provenance === "live"
      ? "LIVE"
      : row.provenance === "scheduled"
        ? "SCHEDULED"
        : row.headwaySec
          ? `EVERY ${formatHeadway(row.headwaySec).toUpperCase()}`
          : "HEADWAY";

  return (
    <span className={`plate plate-${kind}`} data-provenance={row.provenance}>
      {label}
    </span>
  );
}
