import { describe, expect, test } from "vitest";
import { livePathEnabled } from "./config";

describe("livePathEnabled", () => {
  test("defaults to enabled when LIVE_ENABLED is unset", () => {
    expect(livePathEnabled({})).toBe(true);
  });

  test("disables the live path when LIVE_ENABLED is 0", () => {
    expect(livePathEnabled({ LIVE_ENABLED: "0" })).toBe(false);
  });
});
