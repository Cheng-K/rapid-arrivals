export interface FareBreakdown {
  adult: string;
  cash: string;
  cashless: string;
  concession: string;
  fare: string;
}

export interface FareService {
  fares(from: string, to: string): Promise<FareBreakdown>;
}

export interface FareServiceOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class FareServiceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "FareServiceError";
  }
}

const FARE_ENDPOINT = "https://jp-web.myrapid.com.my/endpoint/geoservice/fares";

export function createFareService(
  options: FareServiceOptions = {},
): FareService {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return {
    async fares(from: string, to: string): Promise<FareBreakdown> {
      const params = new URLSearchParams({ agency: "rapidkl", from, to });
      const signal = AbortSignal.timeout(timeoutMs);

      let response: Response;
      try {
        response = await fetchImpl(`${FARE_ENDPOINT}?${params}`, { signal });
      } catch (cause) {
        if (signal.aborted) {
          throw new FareServiceError(
            `fare service -> timeout after ${timeoutMs}ms`,
            { cause },
          );
        }
        throw new FareServiceError("fare service request failed", { cause });
      }

      if (!response.ok) {
        throw new FareServiceError(`fare service -> HTTP ${response.status}`);
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch (cause) {
        if (signal.aborted) {
          throw new FareServiceError(
            `fare service -> timeout after ${timeoutMs}ms`,
            { cause },
          );
        }
        throw new FareServiceError("fare service returned invalid JSON", {
          cause,
        });
      }

      return parseFareBreakdown(body);
    },
  };
}

function parseFareBreakdown(value: unknown): FareBreakdown {
  if (!isRecord(value) || !isRecord(value.fares)) {
    throw new FareServiceError("fare service returned invalid response");
  }

  const { adult, cash, cashless, consession, fare } = value.fares;
  if (
    typeof adult !== "string" ||
    typeof cash !== "string" ||
    typeof cashless !== "string" ||
    typeof consession !== "string" ||
    typeof fare !== "string"
  ) {
    throw new FareServiceError("fare service returned invalid response");
  }

  return { adult, cash, cashless, concession: consession, fare };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
