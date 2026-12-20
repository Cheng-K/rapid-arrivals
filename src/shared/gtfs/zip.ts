import { unzipSync } from "fflate";

/** Zip entry name -> UTF-8 text, so each feed's archive can be diffed by file. */
export function readZipEntries(bytes: Uint8Array): Record<string, string> {
  const decoder = new TextDecoder();

  return Object.fromEntries(
    Object.entries(unzipSync(bytes))
      .filter(([name]) => !isMacMetadata(name))
      .map(([name, data]) => [name, decoder.decode(data)]),
  );
}

/** macOS zip tools add AppleDouble files that are not GTFS tables. */
function isMacMetadata(name: string): boolean {
  const basename = name.split("/").pop() ?? "";

  return name.startsWith("__MACOSX/") || basename.startsWith("._");
}
