// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  useDebouncedValue,
  useOfflineStatus,
  useOnlineStatus,
  useSecondsSince,
} from "./hooks";

const navigatorOnlineDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "onLine",
);

function setNavigatorOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (navigatorOnlineDescriptor) {
    Object.defineProperty(navigator, "onLine", navigatorOnlineDescriptor);
  }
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

describe("useOnlineStatus", () => {
  test("tracks browser online and offline events", () => {
    setNavigatorOnline(true);
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(true);

    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(result.current).toBe(false);

    act(() => {
      setNavigatorOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current).toBe(true);
  });
});

describe("useOfflineStatus", () => {
  test("reports offline when the browser is offline", () => {
    setNavigatorOnline(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true }) as Response),
    );
    const { result } = renderHook(() => useOfflineStatus());
    expect(result.current).toBe(true);
  });

  test("reports offline when the health probe fails while online", async () => {
    setNavigatorOnline(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const { result } = renderHook(() => useOfflineStatus());
    await waitFor(() => expect(result.current).toBe(true));
  });

  test("clears offline when a later probe succeeds", async () => {
    setNavigatorOnline(true);
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue({ ok: true } as Response);
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useOfflineStatus());
    await waitFor(() => expect(result.current).toBe(true));

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
