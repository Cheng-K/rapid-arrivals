import type { RouteMode, StopRoute } from "../types.ts";
import {
  MODE_LABELS,
  ModeGlyph,
  RailLineIcon,
  RouteBadge,
  lineAriaLabel,
  lineHref,
  railLineIconSrc,
} from "./RouteBadge.tsx";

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
              <ModeGlyph mode={mode} size={20} />
              <span className="mode-label">{MODE_LABELS[mode]}</span>
              <span className="route-badges">
                {visible.map((route) => (
                  <RouteBadge key={route.id} route={route} link />
                ))}
                {extra > 0 && <span className="route-more">+{extra}</span>}
              </span>
            </div>
          );
        }

        const visible = modeRoutes.slice(0, RAIL_LIMIT);
        const extra = modeRoutes.length - visible.length;

        return [
          ...visible.map((route) => {
            const iconSrc = railLineIconSrc(route);

            return (
              <a
                className="route-mode-row route-link"
                key={route.id}
                href={lineHref(route.id)}
                aria-label={lineAriaLabel(route)}
              >
                {iconSrc ? (
                  <>
                    <RailLineIcon src={iconSrc} size={24} />
                    <span className="mode-label">{MODE_LABELS[mode]}</span>
                    {route.longName && (
                      <span className="route-line-name">
                        {route.longName}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <ModeGlyph mode={mode} size={24} />
                    <span className="mode-label">{MODE_LABELS[mode]}</span>
                    {route.shortName !== MODE_LABELS[mode] && (
                      <RouteBadge route={route} />
                    )}
                    {route.longName && (
                      <span className="route-line-name">
                        {route.longName}
                      </span>
                    )}
                  </>
                )}
              </a>
            );
          }),
          ...(extra > 0
            ? [
                <div className="route-mode-row" key={`${mode}-more`}>
                  <ModeGlyph mode={mode} size={24} />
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
