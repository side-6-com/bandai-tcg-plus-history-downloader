import { strToU8, zipSync } from "fflate";

export const ZIP_FILE_PREFIX = "bandai-tcg-history";

const MEMBERSHIP_NUMBER = /^[0-9]{1,32}$/;

function assertMembershipNumber(value: string): void {
  if (!MEMBERSHIP_NUMBER.test(value)) {
    throw new Error("invalid membership number");
  }
}

/** `2026-08-22` (UTC date). */
function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Root folder inside the zip: `<membershipNumber>/bandai-tcg-history-2026-08-22`.
 * Mirrors the personal archive layout under `bandai-tcg-api-personal/`.
 */
export function historyZipRoot(membershipNumber: string, nowMs: number): string {
  assertMembershipNumber(membershipNumber);
  return `${membershipNumber}/${ZIP_FILE_PREFIX}-${utcDay(nowMs)}`;
}

/** `bandai-tcg-history-0000935251-2026-08-22.zip` (UTC date). */
export function zipFileName(membershipNumber: string, nowMs: number): string {
  assertMembershipNumber(membershipNumber);
  return `${ZIP_FILE_PREFIX}-${membershipNumber}-${utcDay(nowMs)}.zip`;
}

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
 * `null` means no token is at hand (re-exporting a saved run, whose files were
 * already checked when they were written).
 */
export function assertNoTokenLeak(
  files: ReadonlyMap<string, string>,
  token: string | null,
): void {
  if (!token) return;
  for (const [path, contents] of files) {
    assertNoTokenInFile(path, contents, token);
  }
}

export function assertNoTokenInFile(path: string, contents: string, token: string): void {
  const escapedToken = JSON.stringify(token).slice(1, -1);
  if (path.includes(token) || contents.includes(token) || contents.includes(escapedToken)) {
    throw new ExportBlockedError();
  }
}

/**
 * Builds the zip in memory. Only `zipSync` is used: fflate's async API spawns
 * workers, which the extension CSP blocks. Every entry is nested under
 * `historyZipRoot()`, so the archive unpacks as a run folder rather than
 * scattering files at the top level.
 */
export function buildHistoryZip(
  files: ReadonlyMap<string, string>,
  token: string | null,
  membershipNumber: string,
  nowMs: number,
): Uint8Array {
  assertNoTokenLeak(files, token);
  const root = historyZipRoot(membershipNumber, nowMs);
  const entries: Record<string, Uint8Array> = {};
  for (const [path, contents] of files) {
    entries[`${root}/${path}`] = strToU8(contents);
  }
  return zipSync(entries, { level: 6 });
}
