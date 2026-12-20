export function livePathEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.LIVE_ENABLED !== "0";
}
