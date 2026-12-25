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

const RAIL_LINE_ICONS: Record<string, string> = {
  AGL: "/icons/rail_icons/AGL.png",
  KJL: "/icons/rail_icons/KJL.png",
  SPL: "/icons/rail_icons/SPL.png",
  SAL: "/icons/rail_icons/SAL.png",
  MRL: "/icons/rail_icons/MRL.png",
  BRT: "/icons/rail_icons/BRT.png",
  KGL: "/icons/rail_icons/KGL.png",
  PYL: "/icons/rail_icons/PYL.png",
};

const RAIL_MODES: ReadonlySet<RouteMode> = new Set([
  "lrt",
  "mrt",
  "mrl",
  "brt",
]);

export function railLineIconForCode(shortName: string): string | undefined {
  return RAIL_LINE_ICONS[shortName.trim().toUpperCase()];
}

export function railLineIconSrc(
  route: Pick<StopRoute, "mode" | "shortName">,
): string | undefined {
  if (!RAIL_MODES.has(route.mode)) return undefined;

  return railLineIconForCode(route.shortName);
}

export function RailLineIcon({ src, size }: { src: string; size: number }) {
  return (
    <img
      className="rail-line-icon"
      src={src}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}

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

export function ModeGlyph({
  mode,
  size = 14,
}: {
  mode: RouteMode;
  size?: number;
}) {
  const Icon = MODE_ICONS[mode];

  return (
    <span className="mode-icon" aria-hidden="true">
      <Icon size={size} aria-hidden="true" focusable="false" />
    </span>
  );
}
