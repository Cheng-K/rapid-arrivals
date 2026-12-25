import { useQuery } from "@tanstack/react-query";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { IoSwapVerticalOutline } from "react-icons/io5";
import { StopRoutes } from "../components/StopRoutes.tsx";
import { formatRm } from "../format.ts";
import { useDebouncedValue } from "../hooks.ts";
import {
  SEARCH_DEBOUNCE_MS,
  fareQueryOptions,
  fareStopsQueryOptions,
} from "../queries.ts";
import type { FareBreakdown, Stop } from "../types.ts";

interface Selection {
  id: string;
  stop: Stop | null;
}

interface FieldState {
  selection: Selection | null;
  text: string;
}

function initialField(id?: string): FieldState {
  return id
    ? { selection: { id, stop: null }, text: id }
    : { selection: null, text: "" };
}

function resolveField(field: FieldState, stop: Stop): FieldState {
  if (field.selection?.id !== stop.id || field.selection.stop) return field;

  return {
    selection: { id: stop.id, stop },
    text: field.text === stop.id ? stop.name : field.text,
  };
}

function replaceFareHash(from: string | null, to: string | null) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const query = params.toString();
  const hash = `#/fare${query ? `?${query}` : ""}`;

  if (window.location.hash !== hash) {
    window.history.replaceState(null, "", hash);
  }
}

interface StopPickerProps {
  id: string;
  label: string;
  field: FieldState;
  inputRef: RefObject<HTMLInputElement | null>;
  onTextChange: (text: string) => void;
  onSelect: (stop: Stop) => boolean;
  onClear: () => void;
  labelAction?: ReactNode;
}

function StopPicker({
  id,
  label,
  field,
  inputRef,
  onTextChange,
  onSelect,
  onClear,
  labelAction,
}: StopPickerProps) {
  const [focused, setFocused] = useState(false);
  const trimmed = field.text.trim();
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const selectedName = field.selection?.stop?.name ?? null;
  const pendingPrefill =
    field.selection !== null &&
    field.selection.stop === null &&
    trimmed === field.selection.id;
  const open =
    focused &&
    trimmed.length > 0 &&
    trimmed !== selectedName &&
    !pendingPrefill;
  const query = useQuery(fareStopsQueryOptions(open ? debounced : ""));
  const waiting = debounced !== trimmed;

  const choose = (stop: Stop) => {
    if (onSelect(stop)) setFocused(false);
  };

  return (
    <div
      className="field fare-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div className="fare-field-head">
        <label htmlFor={id}>{label}</label>
        {labelAction}
      </div>
      <div className="search-field fare-search">
        <input
          ref={inputRef}
          id={id}
          type="search"
          value={field.text}
          onChange={(event) => onTextChange(event.target.value)}
          onFocus={() => setFocused(true)}
          placeholder="Search stops"
          autoComplete="off"
          enterKeyHint="search"
        />
        {field.text.length > 0 && (
          <button
            className="icon-button search-clear"
            type="button"
            aria-label={`Clear ${label.toLowerCase()} stop`}
            onClick={() => {
              onClear();
              inputRef.current?.focus();
            }}
          >
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M3 3l10 10M13 3L3 13"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>

      {field.selection?.stop && (
        <div className="fare-selected">
          <StopRoutes routes={field.selection.stop.routes} />
        </div>
      )}

      {open && (
        <div className="fare-results">
          {query.isError ? (
            <p className="hint">Could not search stops.</p>
          ) : waiting || query.isPending ? (
            <p className="hint" role="status">
              Searching…
            </p>
          ) : query.data.stops.length === 0 ? (
            <p className="hint">No stops match “{debounced}”.</p>
          ) : (
            <ul className="search-results fare-result-list" role="list">
              {query.data.stops.map((stop) => (
                <li className="search-result fare-result" key={stop.id}>
                  <div className="result-text">
                    <button
                      className="fare-result-button"
                      type="button"
                      onClick={() => choose(stop)}
                    >
                      <span className="result-name">{stop.name}</span>
                      {stop.code && (
                        <span className="result-code">{stop.code}</span>
                      )}
                    </button>
                    <StopRoutes routes={stop.routes} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function FareResult({
  fromName,
  toName,
  fares,
}: {
  fromName: string;
  toName: string;
  fares: FareBreakdown;
}) {
  return (
    <section className="fare-result-card" aria-label="Fare result">
      <p className="fare-route">
        {fromName} → {toName}
      </p>
      <div className="fare-adult">
        <span className="fare-tier-label">Adult</span>
        <span className="fare-amount fare-amount-adult">
          {formatRm(fares.adult)}
        </span>
      </div>
      <dl className="fare-tiers">
        <div className="fare-tier">
          <dt>Cashless</dt>
          <dd>{formatRm(fares.cashless)}</dd>
        </div>
        <div className="fare-tier">
          <dt>Concession</dt>
          <dd>{formatRm(fares.concession)}</dd>
        </div>
      </dl>
      <p className="fare-note">Fares are from Rapid KL and may change.</p>
    </section>
  );
}

export function FareCalculator({ from, to }: { from?: string; to?: string }) {
  const [fromField, setFromField] = useState<FieldState>(() =>
    initialField(from),
  );
  const [toField, setToField] = useState<FieldState>(() => initialField(to));
  const [sameStopBlocked, setSameStopBlocked] = useState(false);
  const fromInputRef = useRef<HTMLInputElement>(null);
  const toInputRef = useRef<HTMLInputElement>(null);

  const fromId = fromField.selection?.id ?? null;
  const toId = toField.selection?.id ?? null;
  const sameStopIds = fromId !== null && toId !== null && fromId === toId;
  const showSameHint = sameStopIds || sameStopBlocked;

  const fromLookup = useQuery(
    fareStopsQueryOptions(
      fromField.selection && !fromField.selection.stop
        ? fromField.selection.id
        : "",
    ),
  );
  const toLookup = useQuery(
    fareStopsQueryOptions(
      toField.selection && !toField.selection.stop ? toField.selection.id : "",
    ),
  );

  const fareQuery = useQuery(fareQueryOptions(fromId ?? "", toId ?? ""));

  useEffect(() => {
    if (from) toInputRef.current?.focus();
  }, [from]);

  useEffect(() => {
    if (!fromField.selection || fromField.selection.stop) return;
    const stop = fromLookup.data?.stops.find(
      (candidate) => candidate.id === fromField.selection?.id,
    );
    if (stop) setFromField((field) => resolveField(field, stop));
  }, [fromField.selection, fromLookup.data]);

  useEffect(() => {
    if (!toField.selection || toField.selection.stop) return;
    const stop = toLookup.data?.stops.find(
      (candidate) => candidate.id === toField.selection?.id,
    );
    if (stop) setToField((field) => resolveField(field, stop));
  }, [toField.selection, toLookup.data]);

  const changeText = (target: "from" | "to", text: string) => {
    setSameStopBlocked(false);

    if (target === "from") {
      const selection = fromField.selection;
      const nextSelection =
        selection && text !== selection.stop?.name ? null : selection;
      setFromField({ text, selection: nextSelection });
      if (selection && !nextSelection) replaceFareHash(null, toId);
    } else {
      const selection = toField.selection;
      const nextSelection =
        selection && text !== selection.stop?.name ? null : selection;
      setToField({ text, selection: nextSelection });
      if (selection && !nextSelection) replaceFareHash(fromId, null);
    }
  };

  const selectStop = (target: "from" | "to", stop: Stop): boolean => {
    const otherId = target === "from" ? toId : fromId;
    if (otherId === stop.id) {
      setSameStopBlocked(true);

      return false;
    }

    setSameStopBlocked(false);
    const field: FieldState = {
      selection: { id: stop.id, stop },
      text: stop.name,
    };

    if (target === "from") {
      setFromField(field);
      replaceFareHash(stop.id, toId);
    } else {
      setToField(field);
      replaceFareHash(fromId, stop.id);
    }

    return true;
  };

  const clearField = (target: "from" | "to") => {
    setSameStopBlocked(false);

    if (target === "from") {
      setFromField({ selection: null, text: "" });
      replaceFareHash(null, toId);
    } else {
      setToField({ selection: null, text: "" });
      replaceFareHash(fromId, null);
    }
  };

  const swap = () => {
    setSameStopBlocked(false);
    setFromField(toField);
    setToField(fromField);
    replaceFareHash(toId, fromId);
  };

  const fromName = fromField.selection?.stop?.name ?? fromId ?? "";
  const toName = toField.selection?.stop?.name ?? toId ?? "";
  const canSwap = fromId !== null || toId !== null;

  return (
    <main className="screen fare-screen" id="main">
      <h1 className="screen-title">Fare calculator</h1>

      <div className="fare-pickers">
        <StopPicker
          id="fare-from"
          label="From"
          field={fromField}
          inputRef={fromInputRef}
          onTextChange={(text) => changeText("from", text)}
          onSelect={(stop) => selectStop("from", stop)}
          onClear={() => clearField("from")}
          labelAction={
            <button
              className="icon-button fare-swap"
              type="button"
              aria-label="Swap from and to"
              disabled={!canSwap}
              onClick={swap}
            >
              <IoSwapVerticalOutline
                size={18}
                aria-hidden="true"
                focusable="false"
              />
            </button>
          }
        />
        <StopPicker
          id="fare-to"
          label="To"
          field={toField}
          inputRef={toInputRef}
          onTextChange={(text) => changeText("to", text)}
          onSelect={(stop) => selectStop("to", stop)}
          onClear={() => clearField("to")}
        />
      </div>

      {showSameHint ? (
        <p className="hint" role="status">
          From and to must be different stops.
        </p>
      ) : fromId === null || toId === null ? (
        <p className="hint">Choose From and To stops to see the fare.</p>
      ) : fareQuery.isPending ? (
        <p className="hint" role="status">
          Checking fare…
        </p>
      ) : fareQuery.isError ? (
        <div className="notice">
          <p className="notice-title">Could not get fare.</p>
          <p className="notice-body">Check your connection, then try again.</p>
          <button
            className="button"
            type="button"
            onClick={() => void fareQuery.refetch()}
          >
            Retry
          </button>
        </div>
      ) : fareQuery.data ? (
        <FareResult
          fromName={fromName}
          toName={toName}
          fares={fareQuery.data.fares}
        />
      ) : null}
    </main>
  );
}
