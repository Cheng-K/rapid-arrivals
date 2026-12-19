import { afterEach, describe, expect, test, vi } from "vitest";
import { createLogger, type LogLevel } from "./log";

const NOW = new Date("2026-12-19T01:02:03.000Z");
const now = () => NOW;

const capture = () => {
  const lines: string[] = [];
  return {
    lines,
    write: (line: string) => {
      lines.push(line);
    },
  };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createLogger", () => {
  test("writes info as a single json line with time, level and msg", () => {
    const { lines, write } = capture();
    const logger = createLogger({ write, now });

    logger.info("server started");

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\n");
    expect(JSON.parse(lines[0])).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "info",
      msg: "server started",
    });
  });

  test.each<LogLevel>(["info", "warn", "error"])(
    "%s writes its own level",
    (level) => {
      const { lines, write } = capture();
      const logger = createLogger({ write, now });

      logger[level]("message");

      expect(JSON.parse(lines[0])).toEqual({
        time: "2026-12-19T01:02:03.000Z",
        level,
        msg: "message",
      });
    },
  );

  test("includes structured fields in the json object", () => {
    const { lines, write } = capture();
    const logger = createLogger({ write, now });

    logger.info("polled feed", { feed: "avl", count: 3, ok: true });

    expect(JSON.parse(lines[0])).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "info",
      msg: "polled feed",
      feed: "avl",
      count: 3,
      ok: true,
    });
  });

  test("does not let fields override time, level or msg", () => {
    const { lines, write } = capture();
    const logger = createLogger({ write, now });

    logger.warn("real message", {
      time: "1999-01-01T00:00:00.000Z",
      level: "error",
      msg: "fake message",
      feed: "avl",
    });

    expect(JSON.parse(lines[0])).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "warn",
      msg: "real message",
      feed: "avl",
    });
  });

  test("writes each call as its own line in order", () => {
    const { lines, write } = capture();
    const logger = createLogger({ write, now });

    logger.info("first");
    logger.error("second", { code: 500 });

    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0])).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "info",
      msg: "first",
    });
    expect(JSON.parse(lines[1])).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "error",
      msg: "second",
      code: 500,
    });
  });

  test("defaults now to the current time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T05:06:07.000Z"));
    const { lines, write } = capture();
    const logger = createLogger({ write });

    logger.info("tick");

    expect(JSON.parse(lines[0])).toEqual({
      time: "2026-12-19T05:06:07.000Z",
      level: "info",
      msg: "tick",
    });
  });

  test("defaults write to stdout with a trailing newline", () => {
    const spy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const logger = createLogger({ now });

    logger.warn("disk full", { freeBytes: 0 });

    expect(spy).toHaveBeenCalledTimes(1);
    const raw = String(spy.mock.calls[0][0]);
    expect(raw.endsWith("\n")).toBe(true);
    expect(raw.slice(0, -1)).not.toContain("\n");
    expect(JSON.parse(raw)).toEqual({
      time: "2026-12-19T01:02:03.000Z",
      level: "warn",
      msg: "disk full",
      freeBytes: 0,
    });
  });
});
