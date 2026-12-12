import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { parseTable } from "./csv";
import { resolveServiceDay } from "./service-day";
import { readZipEntries } from "./zip";

const fixture = (name: string) =>
  readFileSync(
    join(import.meta.dirname, "../../../test/fixtures/static", name),
  );

let kl: ReturnType<typeof calendar>;
let mrt: ReturnType<typeof calendar>;

function calendar(zip: string) {
  const entries = readZipEntries(fixture(zip));

  return {
    calendars: parseTable(entries["calendar.txt"]),
    calendarDates: parseTable(
      entries["calendar_dates.txt"] ?? "service_id,date,exception_type\n",
    ),
  };
}

beforeAll(() => {
  kl = calendar("rapid-bus-kl.zip");
  mrt = calendar("rapid-bus-mrtfeeder.zip");
});

describe("resolveServiceDay", () => {
  test("resolves in Kuala Lumpur time, not the UTC clock", () => {
    // 2026-12-12T04:00Z is Saturday 12:00 in KL.
    const saturday = resolveServiceDay(
      kl.calendars,
      kl.calendarDates,
      new Date("2026-12-12T04:00:00Z"),
    );

    expect(saturday.date).toBe("20261212");
    expect(saturday.day).toBe("saturday");
    expect(saturday.activeServiceIds).toEqual(["weekend"]);
  });

  test("weekday service on a Wednesday", () => {
    const wednesday = resolveServiceDay(
      kl.calendars,
      kl.calendarDates,
      new Date("2026-12-09T04:00:00Z"),
    );

    expect(wednesday.activeServiceIds).toEqual(["weekday"]);
  });

  test("switches day at MYT midnight, one minute either side", () => {
    const beforeMidnight = resolveServiceDay(
      kl.calendars,
      kl.calendarDates,
      new Date("2026-12-11T15:59:00Z"),
    );
    const afterMidnight = resolveServiceDay(
      kl.calendars,
      kl.calendarDates,
      new Date("2026-12-11T16:01:00Z"),
    );

    expect(beforeMidnight.day).toBe("friday");
    expect(beforeMidnight.activeServiceIds).toEqual(["weekday"]);
    expect(afterMidnight.day).toBe("saturday");
    expect(afterMidnight.activeServiceIds).toEqual(["weekend"]);
  });

  test("applies a removed-service exception from calendar_dates", () => {
    // 2026-12-25 is a Friday: 26103001 would run, but mrtfeeder removes it.
    const christmas = resolveServiceDay(
      mrt.calendars,
      mrt.calendarDates,
      new Date("2026-12-25T04:00:00Z"),
    );

    expect(christmas.activeServiceIds).toEqual(["26103003"]);
  });

  test("reports no-service once mrtfeeder's calendar windows lapse", () => {
    const afterExpiry = resolveServiceDay(
      mrt.calendars,
      mrt.calendarDates,
      new Date("2027-02-01T04:00:00Z"),
    );

    expect(afterExpiry.status).toBe("no-service");
    expect(afterExpiry.activeServiceIds).toEqual([]);
  });

  test("kl is still active on the same date mrtfeeder has expired", () => {
    const afterMrtExpiry = resolveServiceDay(
      kl.calendars,
      kl.calendarDates,
      new Date("2027-02-01T04:00:00Z"),
    );

    expect(afterMrtExpiry.status).toBe("active");
  });
});
