import { afterEach, describe, expect, test, vi } from "vitest";
import { createPollLoop } from "./lifecycle";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createPollLoop", () => {
  test("calls pollOnce on each interval tick", async () => {
    vi.useFakeTimers();
    const pollOnce = vi.fn(async () => {});
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    expect(pollOnce).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(pollOnce).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(pollOnce).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(pollOnce).toHaveBeenCalledTimes(3);

    await loop.stop();
  });

  test("skips a tick while the previous poll is still in flight", async () => {
    vi.useFakeTimers();
    const pending = deferred();
    const pollOnce = vi.fn(() => pending.promise);
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await vi.advanceTimersByTimeAsync(1000);
    expect(pollOnce).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(pollOnce).toHaveBeenCalledTimes(1);

    pending.resolve();
    await loop.stop();
  });

  test("resumes polling after the in-flight poll settles", async () => {
    vi.useFakeTimers();
    const pending = deferred();
    let calls = 0;
    const pollOnce = vi.fn(() => {
      calls += 1;
      return calls === 1 ? pending.promise : Promise.resolve();
    });
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await vi.advanceTimersByTimeAsync(1000);
    expect(pollOnce).toHaveBeenCalledTimes(1);

    pending.resolve();
    await vi.advanceTimersByTimeAsync(1000);
    expect(pollOnce).toHaveBeenCalledTimes(2);

    await loop.stop();
  });

  test("stop clears future ticks", async () => {
    vi.useFakeTimers();
    const pollOnce = vi.fn(async () => {});
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await vi.advanceTimersByTimeAsync(1000);
    expect(pollOnce).toHaveBeenCalledTimes(1);

    await loop.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(pollOnce).toHaveBeenCalledTimes(1);
  });

  test("stop resolves immediately when no poll is in flight", async () => {
    vi.useFakeTimers();
    const pollOnce = vi.fn(async () => {});
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await expect(loop.stop()).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(3000);
    expect(pollOnce).not.toHaveBeenCalled();
  });

  test("stop waits for an in-flight poll to settle", async () => {
    vi.useFakeTimers();
    const pending = deferred();
    const pollOnce = vi.fn(() => pending.promise);
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await vi.advanceTimersByTimeAsync(1000);

    let stopped = false;
    const stopping = loop.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(stopped).toBe(false);
    expect(pollOnce).toHaveBeenCalledTimes(1);

    pending.resolve();
    await stopping;
    expect(stopped).toBe(true);
  });

  test("calling stop twice is safe and still waits for the in-flight poll", async () => {
    vi.useFakeTimers();
    const pending = deferred();
    const pollOnce = vi.fn(() => pending.promise);
    const loop = createPollLoop({ intervalMs: 1000, pollOnce });

    await vi.advanceTimersByTimeAsync(1000);

    let firstDone = false;
    let secondDone = false;
    const first = loop.stop().then(() => {
      firstDone = true;
    });
    const second = loop.stop().then(() => {
      secondDone = true;
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(firstDone).toBe(false);
    expect(secondDone).toBe(false);

    pending.resolve();
    await Promise.all([first, second]);
    expect(firstDone).toBe(true);
    expect(secondDone).toBe(true);
  });
});
