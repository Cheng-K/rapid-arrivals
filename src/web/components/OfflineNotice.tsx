import { useOfflineStatus } from "../hooks.ts";

export function OfflineNotice() {
  const offline = useOfflineStatus();

  if (!offline) return null;

  return (
    <div className="offline-notice" role="status">
      <span className="plate plate-offline">OFFLINE</span>
      <p className="offline-copy">Showing last known arrivals.</p>
    </div>
  );
}
