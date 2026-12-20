import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";
import { parseTable } from "./csv.ts";
import { GTFS_COLUMNS } from "./normalise.ts";
import type { GtfsRow } from "./csv.ts";
import type { Tables } from "./normalise.ts";
import { readZipEntries } from "./zip.ts";

const REQUIRED_FILES = [
  "agency.txt",
  "routes.txt",
  "stops.txt",
  "trips.txt",
  "stop_times.txt",
];

export function toCsv(rows: GtfsRow[], columns: string[]): string {
  const lines = [columns.join(",")];

  for (const row of rows) {
    lines.push(
      columns.map((column) => escapeField(row[column] ?? "")).join(","),
    );
  }

  return `${lines.join("\n")}\n`;
}

export function tablesToZip(tables: Tables): Uint8Array {
  const files: Record<string, Uint8Array> = {};

  for (const [file, columns] of Object.entries(GTFS_COLUMNS)) {
    files[file] = strToU8(toCsv(tables[file] ?? [], columns));
  }

  return zipSync(files);
}

/**
 * Write to a staging path, re-read and validate it, then rename into place. A
 * rename within one directory is atomic, so TransitClock never opens a
 * half-written archive and a failed run leaves yesterday's import untouched.
 */
export async function publishZip(
  tables: Tables,
  targetPath: string,
): Promise<void> {
  const stagingPath = `${targetPath}.staging`;

  await writeFile(stagingPath, tablesToZip(tables));

  try {
    assertImportable(await readFile(stagingPath));
    await rename(stagingPath, targetPath);
  } catch (error) {
    await rm(stagingPath, { force: true });
    throw error;
  }
}

function assertImportable(bytes: Uint8Array): void {
  const entries = readZipEntries(bytes);

  for (const file of REQUIRED_FILES) {
    const text = entries[file];

    if (!text || parseTable(text).length === 0) {
      throw new Error(`merged archive has no rows in ${file}`);
    }
  }
}

function escapeField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
