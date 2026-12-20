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

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return online;
}

const REACHABILITY_INTERVAL_MS = 30_000;

export function useOfflineStatus(): boolean {
  const online = useOnlineStatus();
  const [reachable, setReachable] = useState(true);

  useEffect(() => {
    if (!online) return;

    let active = true;
    let controller: AbortController | null = null;

    const probe = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch("/api/health", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (active) setReachable(response.ok);
      } catch {
        if (active) setReachable(false);
      }
    };

    const onOnline = () => {
      setReachable(true);
      void probe();
    };

    void probe();
    const timer = setInterval(probe, REACHABILITY_INTERVAL_MS);
    window.addEventListener("online", onOnline);

    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      controller?.abort();
    };
  }, [online]);

  return !online || !reachable;
}
