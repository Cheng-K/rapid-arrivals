import { parse } from "csv-parse/sync";

export type GtfsRow = Record<string, string>;

/** Header-driven by construction: csv-parse keys each row by its own header. */
export function parseTable(text: string): GtfsRow[] {
  return parse(text, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
  }) as GtfsRow[];
}
