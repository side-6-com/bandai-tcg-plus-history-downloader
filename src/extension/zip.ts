import { strToU8, zipSync } from "fflate";

export const ZIP_FILE_PREFIX = "bandai-tcg-history";

/** Thrown instead of exporting files that contain the session token. */
export class ExportBlockedError extends Error {
  constructor() {
    super("export blocked: a downloaded file contains the session token");
    this.name = "ExportBlockedError";
  }
}

/**
 * Defence in depth: the token must never leave the machine inside the zip. The
 * message deliberately does not include the token or the offending path.
 */
export function assertNoTokenLeak(
  files: ReadonlyMap<string, string>,
  token: string,
): void {
  if (token.length === 0) return;
  for (const contents of files.values()) {
    if (contents.includes(token)) throw new ExportBlockedError();
  }
}

/**
 * Builds the zip in memory. Only `zipSync` is used: fflate's async API spawns
 * workers, which the extension CSP blocks.
 */
export function buildHistoryZip(
  files: ReadonlyMap<string, string>,
  token: string,
): Uint8Array {
  assertNoTokenLeak(files, token);
  const entries: Record<string, Uint8Array> = {};
  for (const [path, contents] of files) {
    entries[path] = strToU8(contents);
  }
  return zipSync(entries, { level: 6 });
}

/** `bandai-tcg-history-2026-08-22.zip` (UTC date). */
export function zipFileName(nowMs: number): string {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  return `${ZIP_FILE_PREFIX}-${day}.zip`;
}
