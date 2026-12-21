import { FaBus, FaTrain, FaTrainSubway, FaTrainTram } from "react-icons/fa6";
import type { IconType } from "react-icons";
import { blockColors } from "../format.ts";
import type { RouteMode, StopRoute } from "../types.ts";

export const MODE_LABELS: Record<RouteMode, string> = {
  bus: "BUS",
  lrt: "LRT",
  mrt: "MRT",
  mrl: "MONORAIL",
  brt: "BRT",
};

const MODE_ICONS: Record<RouteMode, IconType> = {
  bus: FaBus,
  lrt: FaTrain,
  mrt: FaTrainSubway,
  mrl: FaTrainTram,
  brt: FaBus,
};

type LabelRoute = Pick<StopRoute, "mode" | "shortName" | "longName">;

export function lineAriaLabel(route: LabelRoute): string {
  return `${MODE_LABELS[route.mode]} ${route.shortName}${
    route.longName ? ` · ${route.longName}` : ""
  }`;
}

export function lineHref(routeId: string): string {
  return `#/lines/${encodeURIComponent(routeId)}`;
}

export function RouteBadge({
  route,
  link = false,
}: {
  route: StopRoute;
  link?: boolean;
}) {
  const title = lineAriaLabel(route);
  const style = blockColors(route.color, route.textColor);

  if (link) {
    return (
      <a
        className="route-badge route-badge-link"
        href={lineHref(route.id)}
        style={style}
        title={title}
        aria-label={title}
      >
        <span className="route-badge-text">{route.shortName}</span>
      </a>
    );
  }

  return (
    <span className="route-badge" style={style} title={title}>
      {route.shortName}
    </span>
  );
}

export function ModeGlyph({ mode }: { mode: RouteMode }) {
  const Icon = MODE_ICONS[mode];

  return (
    <span className="mode-icon" aria-hidden="true">
      <Icon size={14} aria-hidden="true" focusable="false" />
    </span>
  );
}
