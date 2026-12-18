import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);

    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function useSecondsSince(sinceMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (sinceMs === null) return;

    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [sinceMs]);

  return sinceMs === null ? 0 : Math.max(0, Math.floor((now - sinceMs) / 1000));
}
