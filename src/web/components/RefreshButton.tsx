import { FaRotateRight } from "react-icons/fa6";

interface Props {
  refreshing: boolean;
  label: string;
  onClick: () => void;
}

export function RefreshButton({ refreshing, label, onClick }: Props) {
  return (
    <button
      className="icon-button refresh-button"
      type="button"
      aria-label={refreshing ? "Refreshing arrivals" : label}
      aria-busy={refreshing}
      disabled={refreshing}
      onClick={onClick}
    >
      {refreshing ? (
        <span className="refresh-dots" aria-hidden="true">
          <span className="refresh-dot" />
          <span className="refresh-dot" />
          <span className="refresh-dot" />
        </span>
      ) : (
        <FaRotateRight size={18} aria-hidden="true" />
      )}
    </button>
  );
}
