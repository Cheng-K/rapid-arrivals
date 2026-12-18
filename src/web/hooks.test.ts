// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useDebouncedValue, useSecondsSince } from "./hooks";

afterEach(() => {
  vi.useRealTimers();
});

describe("useDebouncedValue", () => {
  test("holds the previous value until the delay has passed", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 250),
      { initialProps: { value: "s" } },
    );

    rerender({ value: "se" });
    expect(result.current).toBe("s");

    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ value: "set" });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe("s");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe("set");
  });
});

describe("useSecondsSince", () => {
  test("counts whole seconds since a timestamp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T05:00:00Z"));
    const since = Date.now();
    const { result } = renderHook(() => useSecondsSince(since));

    expect(result.current).toBe(0);

    act(() => {
      vi.advanceTimersByTime(3_200);
    });

    expect(result.current).toBe(3);
  });
});
