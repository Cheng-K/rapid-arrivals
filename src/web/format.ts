import type { Route } from "./types.ts";

const INK = "#14212B";
const PAPER = "#F6F6F2";
const MIN_CONTRAST = 4.5;

export function formatCountdown(remainingSec: number): string {
  if (remainingSec <= 0) return "Now";

  const minutes = Math.ceil(remainingSec / 60);
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function formatAge(ageSec: number): string {
  const whole = Math.max(0, Math.floor(ageSec));

  return whole < 60 ? `${whole} s old` : `${Math.floor(whole / 60)} min old`;
}

export function formatAgo(ageSec: number): string {
  const whole = Math.max(0, Math.floor(ageSec));
  if (whole < 5) return "just now";
  if (whole < 60) return `${whole} s ago`;

  return `${Math.floor(whole / 60)} min ago`;
}

export function blockColors(
  background: string,
  foreground: string,
): { background: string; color: string } {
  const backgroundRgb = parseHex(background);
  const foregroundRgb = parseHex(foreground);

  if (
    backgroundRgb &&
    foregroundRgb &&
    contrastRatio(backgroundRgb, foregroundRgb) >= MIN_CONTRAST
  ) {
    return {
      background: `#${toHex(backgroundRgb)}`,
      color: `#${toHex(foregroundRgb)}`,
    };
  }

  const inkRgb = parseHex(INK) as [number, number, number];
  if (backgroundRgb && contrastRatio(backgroundRgb, inkRgb) >= MIN_CONTRAST) {
    return {
      background: `#${toHex(backgroundRgb)}`,
      color: INK,
    };
  }

  return { background: INK, color: PAPER };
}

export function formatDistance(distanceM: number): string {
  return distanceM < 1000
    ? `${Math.round(distanceM)} m`
    : `${(distanceM / 1000).toFixed(1)} km`;
}

export function formatHeadway(headwaySec: number): string {
  return headwaySec >= 60
    ? `${Math.round(headwaySec / 60)} min`
    : `${Math.round(headwaySec)} s`;
}

export function formatHeaderDate(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(at);
  const part = (type: string) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";

  return `KL · ${part("weekday")} ${part("day")} ${part("month")}`;
}

export const LAST_KNOWN_AFTER_SEC = 10 * 60;

export function isLastKnown(ageSec: number): boolean {
  return ageSec >= LAST_KNOWN_AFTER_SEC;
}

export function formatRm(amount: string): string {
  const value = Number(amount);

  return Number.isFinite(value) ? `RM ${value.toFixed(2)}` : `RM ${amount}`;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  const queryStart = raw.indexOf("?");
  const path = queryStart === -1 ? raw : raw.slice(0, queryStart);
  const query = queryStart === -1 ? "" : raw.slice(queryStart + 1);

  if (path === "/about") return { name: "about" };
  if (path === "/lines") return { name: "lines" };
  if (path === "/fare") return parseFareRoute(query);

  const line = /^\/lines\/([^/]+)$/.exec(path);
  if (line) {
    const id = decodeSegment(line[1]);
    if (id !== null) return { name: "line", id };
  }

  const stop = /^\/stop\/([^/]+)$/.exec(path);
  if (stop) {
    const id = decodeSegment(stop[1]);
    if (id !== null) return { name: "stop", id };
  }

  return { name: "home" };
}

function parseFareRoute(query: string): Route {
  const params = new URLSearchParams(query);
  const route: { name: "fare"; from?: string; to?: string } = {
    name: "fare",
  };

  for (const key of ["from", "to"] as const) {
    const raw = params.get(key);
    if (!raw) continue;

    const decoded = decodeSegment(raw);
    if (decoded !== null) route[key] = decoded;
  }

  return route;
}

function decodeSegment(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value);

    return decoded.includes("\uFFFD") ? null : decoded;
  } catch {
    return null;
  }
}

function parseHex(value: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;

  let hex = match[1];
  if (hex.length === 3) {
    hex = [...hex].map((char) => char + char).join("");
  }

  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function toHex(rgb: [number, number, number]): string {
  return rgb
    .map((channel) => channel.toString(16).padStart(2, "0").toUpperCase())
    .join("");
}

function contrastRatio(
  left: [number, number, number],
  right: [number, number, number],
): number {
  const lighter = Math.max(luminance(left), luminance(right));
  const darker = Math.min(luminance(left), luminance(right));

  return (lighter + 0.05) / (darker + 0.05);
}

function luminance([red, green, blue]: [number, number, number]): number {
  const channel = (value: number) => {
    const normalized = value / 255;

    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };

  return (
    0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
  );
}
