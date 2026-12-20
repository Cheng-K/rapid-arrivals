import { FaBus, FaTrain, FaTrainSubway, FaTrainTram } from "react-icons/fa6";
import type { IconType } from "react-icons";
import { blockColors } from "../format.ts";
import type { RouteMode, StopRoute } from "../types.ts";

const MODE_LABELS: Record<RouteMode, string> = {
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
const BUS_LIMIT = 4;
const RAIL_LIMIT = 2;

interface ModeGroup {
  mode: RouteMode;
  routes: StopRoute[];
}

function groupModes(routes: StopRoute[]): ModeGroup[] {
  const groups: ModeGroup[] = [];

  for (const route of routes) {
    const group = groups.find((candidate) => candidate.mode === route.mode);
    if (group) group.routes.push(route);
    else groups.push({ mode: route.mode, routes: [route] });
  }

  return groups;
}

export function StopRoutes({ routes }: { routes: StopRoute[] | undefined }) {
  if (!routes || routes.length === 0) return null;

  return (
    <div className="result-routes">
      {groupModes(routes).flatMap(({ mode, routes: modeRoutes }) => {
        if (mode === "bus") {
          const visible = modeRoutes.slice(0, BUS_LIMIT);
          const extra = modeRoutes.length - visible.length;

          return (
            <div className="route-mode-row" key={mode}>
              <ModeGlyph mode={mode} />
              <span className="mode-label">{MODE_LABELS[mode]}</span>
              <span className="route-badges">
                {visible.map((route) => (
                  <RouteBadge key={route.id} route={route} />
                ))}
                {extra > 0 && <span className="route-more">+{extra}</span>}
              </span>
            </div>
          );
        }

        const visible = modeRoutes.slice(0, RAIL_LIMIT);
        const extra = modeRoutes.length - visible.length;

        return [
          ...visible.map((route) => (
            <div className="route-mode-row" key={route.id}>
              <ModeGlyph mode={mode} />
              <span className="mode-label">{MODE_LABELS[mode]}</span>
              {route.shortName !== MODE_LABELS[mode] && (
                <RouteBadge route={route} />
              )}
              {route.longName && (
                <span className="route-line-name">{route.longName}</span>
              )}
            </div>
          )),
          ...(extra > 0
            ? [
                <div className="route-mode-row" key={`${mode}-more`}>
                  <ModeGlyph mode={mode} />
                  <span className="mode-label">{MODE_LABELS[mode]}</span>
                  <span className="route-more">+{extra}</span>
                </div>,
              ]
            : []),
        ];
      })}
    </div>
  );
}

function RouteBadge({ route }: { route: StopRoute }) {
  const title = `${MODE_LABELS[route.mode]} ${route.shortName}${
    route.longName ? ` · ${route.longName}` : ""
  }`;

  return (
    <span
      className="route-badge"
      style={blockColors(route.color, route.textColor)}
      title={title}
    >
      {route.shortName}
    </span>
  );
}

function ModeGlyph({ mode }: { mode: RouteMode }) {
  const Icon = MODE_ICONS[mode];

  return (
    <span className="mode-icon" aria-hidden="true">
      <Icon size={14} aria-hidden="true" focusable="false" />
    </span>
  );
}
