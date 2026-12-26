import { describe, expect, test } from "vitest";
import {
  blockColors,
  formatAge,
  formatAgo,
  formatCountdown,
  formatDistance,
  formatHeaderDate,
  formatHeadway,
  formatRm,
  isLastKnown,
  parseHash,
} from "./format";

describe("formatCountdown", () => {
  test("rounds up to whole minutes", () => {
    expect(formatCountdown(1)).toBe("1 min");
    expect(formatCountdown(30)).toBe("1 min");
    expect(formatCountdown(61)).toBe("2 min");
  });

  test("reads Now at or past zero", () => {
    expect(formatCountdown(0)).toBe("Now");
    expect(formatCountdown(-12)).toBe("Now");
  });

  test("switches to hours with remaining minutes", () => {
    expect(formatCountdown(3600)).toBe("1 h");
    expect(formatCountdown(3900)).toBe("1 h 5 min");
  });
});

describe("formatAge", () => {
  test("shows seconds under a minute and minutes above", () => {
    expect(formatAge(0)).toBe("0 s old");
    expect(formatAge(45)).toBe("45 s old");
    expect(formatAge(60)).toBe("1 min old");
    expect(formatAge(89)).toBe("1 min old");
  });
});

describe("formatAgo", () => {
  test("shows just now, then seconds, then minutes", () => {
    expect(formatAgo(3)).toBe("just now");
    expect(formatAgo(12)).toBe("12 s ago");
    expect(formatAgo(125)).toBe("2 min ago");
  });
});

describe("formatDistance", () => {
  test("shows integer metres below a kilometre and one decimal above", () => {
    expect(formatDistance(0)).toBe("0 m");
    expect(formatDistance(350)).toBe("350 m");
    expect(formatDistance(999)).toBe("999 m");
    expect(formatDistance(1000)).toBe("1.0 km");
    expect(formatDistance(1234)).toBe("1.2 km");
  });
});

describe("formatHeadway", () => {
  test("reads in minutes, or seconds under a minute", () => {
    expect(formatHeadway(1800)).toBe("30 min");
    expect(formatHeadway(360)).toBe("6 min");
    expect(formatHeadway(45)).toBe("45 s");
  });
});

describe("blockColors", () => {
  test("keeps a legible feed pair", () => {
    expect(blockColors("21618C", "FFFFFF")).toEqual({
      background: "#21618C",
      color: "#FFFFFF",
    });
  });

  test("prints ink on the feed colour when the feed text fails but ink clears 4.5:1", () => {
    expect(blockColors("FFCD00", "FFFFFF")).toEqual({
      background: "#FFCD00",
      color: "#14212B",
    });
    expect(blockColors("e57200", "FFFFFF")).toEqual({
      background: "#E57200",
      color: "#14212B",
    });
  });

  test("falls back to ink on paper when the pair is empty or illegible", () => {
    const fallback = { background: "#14212B", color: "#F6F6F2" };

    expect(blockColors("", "")).toEqual(fallback);
    expect(blockColors("808080", "FFFFFF")).toEqual(fallback);
    expect(blockColors("nope", "FFFFFF")).toEqual(fallback);
  });
});

describe("formatHeaderDate", () => {
  test("formats the date in Kuala Lumpur time", () => {
    expect(formatHeaderDate(new Date("2026-12-12T05:00:00Z"))).toBe(
      "KL · Sat 12 Dec",
    );
    expect(formatHeaderDate(new Date("2026-12-12T17:00:00Z"))).toBe(
      "KL · Sun 13 Dec",
    );
  });
});

describe("parseHash", () => {
  test("routes home, about and stop detail, with the old search hash falling home", () => {
    expect(parseHash("")).toEqual({ name: "home" });
    expect(parseHash("#/")).toEqual({ name: "home" });
    expect(parseHash("#/search")).toEqual({ name: "home" });
    expect(parseHash("#/about")).toEqual({ name: "about" });
    expect(parseHash("#/stop/1005840")).toEqual({
      name: "stop",
      id: "1005840",
    });
    expect(parseHash("#/anything-else")).toEqual({ name: "home" });
  });

  test("routes lines list and line detail with encoded ids", () => {
    expect(parseHash("#/lines")).toEqual({ name: "lines" });
    expect(parseHash("#/lines/AG")).toEqual({ name: "line", id: "AG" });
    expect(parseHash("#/lines/U%203030")).toEqual({
      name: "line",
      id: "U 3030",
    });
    expect(parseHash("#/lines/")).toEqual({ name: "home" });
    expect(parseHash("#/lines/AG/extra")).toEqual({ name: "home" });
  });

  test("falls back home on malformed percent-encoded ids", () => {
    expect(parseHash("#/lines/%E0%A4%A")).toEqual({ name: "home" });
    expect(parseHash("#/stop/%E0%A4%A")).toEqual({ name: "home" });
  });
});

describe("parseHash fare", () => {
  test("routes the fare screen with and without from and to params", () => {
    expect(parseHash("#/fare")).toEqual({ name: "fare" });
    expect(parseHash("#/fare?")).toEqual({ name: "fare" });
    expect(parseHash("#/fare?from=KJ15")).toEqual({
      name: "fare",
      from: "KJ15",
    });
    expect(parseHash("#/fare?from=KJ15&to=MR1")).toEqual({
      name: "fare",
      from: "KJ15",
      to: "MR1",
    });
    expect(parseHash("#/fare?to=MR1")).toEqual({ name: "fare", to: "MR1" });
  });

  test("decodes encoded stop ids and drops empty or malformed ones", () => {
    expect(parseHash("#/fare?from=AG%201&to=MR1")).toEqual({
      name: "fare",
      from: "AG 1",
      to: "MR1",
    });
    expect(parseHash("#/fare?from=&to=MR1")).toEqual({
      name: "fare",
      to: "MR1",
    });
    expect(parseHash("#/fare?from=%E0%A4%A&to=MR1")).toEqual({
      name: "fare",
      to: "MR1",
    });
  });
});

describe("formatRm", () => {
  test("formats string amounts as two-decimal RM", () => {
    expect(formatRm("4.00")).toBe("RM 4.00");
    expect(formatRm("3.5")).toBe("RM 3.50");
    expect(formatRm("12")).toBe("RM 12.00");
    expect(formatRm("1.90")).toBe("RM 1.90");
  });
});

describe("isLastKnown", () => {
  test("demotes data once it reaches ten minutes of age", () => {
    expect(isLastKnown(599)).toBe(false);
    expect(isLastKnown(600)).toBe(true);
  });
});
