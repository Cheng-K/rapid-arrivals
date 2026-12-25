export type RouteMode = "bus" | "lrt" | "mrt" | "mrl" | "brt";

export interface StopRoute {
  id: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: string;
  mode: RouteMode;
}

export interface Stop {
  id: string;
  name: string;
  code: string;
  desc: string;
  lat: number;
  lon: number;
  distanceM?: number;
  routes?: StopRoute[];
}

export interface Arrival {
  routeId: string;
  routeShortName: string;
  routeColor: string;
  routeTextColor: string;
  directionId: string;
  headsign: string;
  provenance: "live" | "scheduled" | "scheduled_headway";
  etaSec: number | null;
  ageSec: number | null;
  vehicleId?: string;
  headwaySec?: number;
  serviceStart?: string;
  serviceEnd?: string;
}

export interface Vehicle {
  vehicleId: string;
  routeId: string;
  routeShortName: string;
  routeColor: string;
  routeTextColor: string;
  lat: number;
  lon: number;
  bearing: number | null;
  reportedAt: string;
}

export interface ArrivalsResponse {
  stop: { id: string; name: string; lat: number; lon: number };
  serverTime: string;
  arrivals: Arrival[];
  vehicles: Vehicle[];
  attribution: string;
}

export interface SearchResponse {
  stops: Stop[];
}

export interface LineStop extends Stop {
  sequence: number;
}

export interface LinePattern {
  directionId: string;
  headsign: string;
  loop: boolean;
  stops: LineStop[];
}

export interface RouteListItem extends StopRoute {
  agencyId: string;
  directionCount: number;
  stopCount: number;
}

export interface RoutesResponse {
  routes: RouteListItem[];
}

export interface RouteDetailResponse {
  route: RouteListItem;
  patterns: LinePattern[];
}

export type Route =
  | { name: "home" }
  | { name: "about" }
  | { name: "stop"; id: string }
  | { name: "lines" }
  | { name: "line"; id: string };
