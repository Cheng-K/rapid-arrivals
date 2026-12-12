import { expect, test } from "vitest";
import { realtimeUrl, staticUrl } from "./upstream";

test("realtime feed url carries the mandatory trailing slash", () => {
  expect(realtimeUrl("rapid-bus-kl")).toBe(
    "https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-kl",
  );
});

test("static archive url carries the mandatory trailing slash", () => {
  expect(staticUrl("rapid-bus-mrtfeeder")).toBe(
    "https://api.data.gov.my/gtfs-static/prasarana/?category=rapid-bus-mrtfeeder",
  );
});
