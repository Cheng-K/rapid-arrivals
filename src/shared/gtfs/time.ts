// The rail feed emits single-digit hours ("6:00:00") alongside "24:00:00".
const GTFS_TIME = /^(\d{1,2}):(\d{2}):(\d{2})$/;

/**
 * Seconds since midnight. Hours past 24 are valid: GTFS uses them for service
 * that continues after the last bus of the day.
 */
export function parseGtfsTime(value: string): number {
  const match = GTFS_TIME.exec(value);
  if (!match) throw new Error(`invalid GTFS time: "${value}"`);

  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}
