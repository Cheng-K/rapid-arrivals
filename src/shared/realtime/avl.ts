import gtfs from "gtfs-realtime-bindings";

const { FeedMessage } = gtfs.transit_realtime;

/** One vehicle, flattened out of the protobuf so the rules stay testable. */
export interface VehicleReport {
  entityId: string;
  vehicleId: string;
  tripId: string | null;
  routeId: string | null;
  startTime: string | null;
  startDate: string | null;
  timestamp: number | null;
  lat: number | null;
  lon: number | null;
  speed: number | null;
  bearing: number | null;
}

export interface DecodedFeed {
  feed: string;
  headerTimestamp: number | null;
  reports: VehicleReport[];
}

export interface FeedInput {
  feed: string;
  headerTimestamp?: number | null;
  reports: VehicleReport[];
}

export function decodeFeed(feed: string, bytes: Uint8Array): DecodedFeed {
  const message = FeedMessage.decode(bytes);

  return {
    feed,
    headerTimestamp: toSeconds(message.header?.timestamp),
    reports: (message.entity ?? []).map((entity) => {
      const vehicle = entity.vehicle;

      return {
        entityId: entity.id ?? "",
        vehicleId: vehicle?.vehicle?.id ?? "",
        tripId: vehicle?.trip?.tripId ?? null,
        routeId: vehicle?.trip?.routeId ?? null,
        startTime: vehicle?.trip?.startTime ?? null,
        startDate: vehicle?.trip?.startDate ?? null,
        timestamp: toSeconds(vehicle?.timestamp),
        lat: vehicle?.position?.latitude ?? null,
        lon: vehicle?.position?.longitude ?? null,
        speed: vehicle?.position?.speed ?? null,
        bearing: vehicle?.position?.bearing ?? null,
      };
    }),
  };
}

/**
 * One FeedMessage for TransitClock, which accepts a single AVL URL. Both
 * upstream feeds number their entities from 0, so ids are prefixed by feed.
 */
export function encodeFeeds(feeds: FeedInput[]): Uint8Array {
  const entity = feeds.flatMap(({ feed, reports }) =>
    reports
      .filter(
        (report) =>
          report.timestamp !== null &&
          report.lat !== null &&
          report.lon !== null,
      )
      .map((report) => ({
        id: `${feed}:${report.entityId}`,
        vehicle: {
          trip: {
            tripId: report.tripId ?? undefined,
            routeId: report.routeId ?? undefined,
            // start_time is how TransitClock anchors a headway trip to real time.
            startTime: report.startTime ?? undefined,
            startDate: report.startDate ?? undefined,
          },
          position: {
            latitude: report.lat as number,
            longitude: report.lon as number,
            ...(report.bearing === null ? {} : { bearing: report.bearing }),
            ...(report.speed === null ? {} : { speed: report.speed }),
          },
          timestamp: report.timestamp ?? undefined,
          vehicle: { id: report.vehicleId },
        },
      })),
  );

  const headerTimestamp = Math.max(
    0,
    ...feeds.map((feed) => feed.headerTimestamp ?? 0),
  );

  return FeedMessage.encode({
    header: {
      gtfsRealtimeVersion: "2.0",
      incrementality: 0,
      timestamp: headerTimestamp,
    },
    entity,
  }).finish();
}

/**
 * protobufjs decodes int64 as a Long object, not a number, so every timestamp
 * needs unwrapping before it can be compared with a clock.
 */
function toSeconds(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;

  const long = value as { low?: unknown; high?: unknown; unsigned?: boolean };
  if (typeof long.low === "number" && typeof long.high === "number") {
    return long.high * 2 ** 32 + (long.low >>> 0);
  }

  return null;
}
