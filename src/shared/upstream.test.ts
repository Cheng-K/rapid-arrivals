import { expect, test } from "vitest";
import { realtimeUrl } from "./upstream";

test("realtime feed url carries the mandatory trailing slash", () => {
  expect(realtimeUrl("rapid-bus-kl")).toBe(
    "https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-kl",
  );
});
