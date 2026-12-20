export interface PollLoop {
  stop(): Promise<void>;
}

export function createPollLoop(options: {
  intervalMs: number;
  pollOnce: () => Promise<void>;
}): PollLoop {
  let inFlight: Promise<void> | null = null;

  const timer = setInterval(() => {
    if (inFlight) return;

    const run = options.pollOnce();
    inFlight = run;
    const clear = () => {
      if (inFlight === run) inFlight = null;
    };
    run.then(clear, clear);
  }, options.intervalMs);

  return {
    async stop() {
      clearInterval(timer);
      await inFlight;
    },
  };
}
