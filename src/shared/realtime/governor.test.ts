import { describe, expect, test } from "vitest";
import { createGovernor } from "./governor";

function clock(start = 0) {
  let value = start;

  return {
    now: () => value,
    advance: (seconds: number) => {
      value += seconds;
    },
  };
}

describe("createGovernor", () => {
  test("allows a burst up to capacity, then refuses", () => {
    const time = clock();
    const governor = createGovernor(3.5, time.now);

    expect([
      governor.tryTake(),
      governor.tryTake(),
      governor.tryTake(),
    ]).toEqual([true, true, true]);
    expect(governor.tryTake()).toBe(false);
  });

  test("refills over time without exceeding the sustained rate", () => {
    const time = clock();
    const governor = createGovernor(3.5, time.now);
    let taken = 0;

    for (let second = 0; second < 120; second += 1) {
      if (governor.tryTake()) taken += 1;
      time.advance(1);
    }

    // 3.5 initial + 3.5/min over two minutes = 10.5, so 10 requests.
    expect(taken).toBe(10);
  });
});
