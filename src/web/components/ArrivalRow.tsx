import {
  blockColors,
  formatAge,
  formatAgo,
  formatCountdown,
  formatHeadway,
  isLastKnown,
} from "../format.ts";
import type { Arrival } from "../types.ts";
import {
  RailLineIcon,
  railLineIconForCode,
} from "./RouteBadge.tsx";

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
  const routeIconSrc = railLineIconForCode(row.routeShortName);

  return (
    <article
      className={lead ? "arrival-row arrival-row-lead" : "arrival-row"}
      data-provenance={row.provenance}
    >
      <a
        className={
          routeIconSrc
            ? "route-block route-block-link route-block-icon"
            : "route-block route-block-link"
        }
        href={`#/lines/${encodeURIComponent(row.routeId)}`}
        aria-label={`Line ${row.routeShortName}`}
        style={
          routeIconSrc ? undefined : blockColors(row.routeColor, row.routeTextColor)
        }
      >
        {routeIconSrc ? (
          <RailLineIcon src={routeIconSrc} size={24} />
        ) : (
          row.routeShortName
        )}
      </a>
      <span className="headsign">{row.headsign}</span>
      {lastKnown ? (
        <span className="row-last-known">
          Last known {formatAgo(elapsedSec)}
        </span>
      ) : headway ? (
        <span className="row-window">
          {row.serviceStart}–{row.serviceEnd}
        </span>
      ) : (
        <span className="countdown" role="timer" aria-live="off">
          {formatCountdown(remaining)}
        </span>
      )}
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
