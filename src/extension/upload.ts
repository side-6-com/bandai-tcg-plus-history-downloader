/**
 * The "Send to side-6" flow: a second, separate export zip, sealed into the
 * s6up envelope and posted to the upload service.
 *
 * Nothing here runs while `UPLOAD_KEYS` is empty. Configuration and I/O are
 * dependencies, so tests inject a known-answer recipient key, a fake fetch and
 * a fake permission prompt without editing `uploadConfig.ts`.
 */

import { ENVELOPE_MAX_ZIP_BYTES, seal, type UploadPublicKey } from "../core/envelope";
import { UPLOAD_KEYS } from "./uploadConfig";
import { buildHistoryZip, ExportBlockedError } from "./zip";

/** The Worker's only route. */
export const UPLOAD_PATH = "/v1/uploads";

/** Posts to `<origin>/v1/uploads`. */
export function uploadEndpoint(origin: string): string {
  return `${origin}${UPLOAD_PATH}`;
}

/** The optional host permission pattern for the upload origin. */
export function uploadOriginPattern(origin: string): string {
  return `${origin}/*`;
}

/** The upload UI (and every upload code path) exists only when a key is pinned. */
export function isUploadEnabled(keys: readonly UploadPublicKey[] = UPLOAD_KEYS): boolean {
  return keys.length > 0;
}

/** The files and choices one upload is built from. */
export interface UploadArchive {
  files: ReadonlyMap<string, string>;
  /** The session token, or null when it is not at hand. */
  token: string | null;
  membershipNumber: string;
  nowMs: number;
  /** The upload checkbox, never the download one. */
  includeToken: boolean;
}

/** Thrown when the upload zip would not fit the envelope size limit. */
export class UploadTooLargeError extends Error {
  constructor(readonly zipBytes: number) {
    super(`upload zip is ${zipBytes} bytes, over the s6up limit`);
    this.name = "UploadTooLargeError";
  }
}

/**
 * Builds the upload zip separately from the download zip: it uses the upload
 * token checkbox, and `buildHistoryZip` still runs the leak guard over every
 * downloaded file. The size is checked here so an oversized archive is refused
 * before anything is sealed.
 */
export function buildUploadZip(archive: UploadArchive): Uint8Array {
  const zip = buildHistoryZip(
    archive.files,
    archive.token,
    archive.membershipNumber,
    archive.nowMs,
    { includeToken: archive.includeToken },
  );
  if (zip.length > ENVELOPE_MAX_ZIP_BYTES) throw new UploadTooLargeError(zip.length);
  return zip;
}

const RECEIPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UploadReceipt {
  receiptId: string;
}

/**
 * Type guard for the 201 body. Unknown extra fields are ignored, but a missing
 * or malformed `receiptId` is rejected instead of being cast.
 */
export function parseUploadReceipt(value: unknown): UploadReceipt | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const receiptId = (value as Record<string, unknown>).receiptId;
  if (typeof receiptId !== "string" || !RECEIPT_ID.test(receiptId)) return null;
  return { receiptId };
}

export type UploadOutcome =
  | { kind: "not-configured" }
  | { kind: "permission-denied" }
  | { kind: "nothing-to-send" }
  | { kind: "blocked" }
  | { kind: "too-large" }
  | { kind: "sent"; receiptId: string }
  | { kind: "rate-limited" }
  | { kind: "unavailable" }
  | { kind: "invalid" }
  | { kind: "bad-response" }
  | { kind: "network" }
  | { kind: "failed" };

export interface UploadDeps {
  origin: string;
  /** Active first, then retiring; the first key seals. */
  keys: readonly UploadPublicKey[];
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
  /** Requests the upload origin; called from the click's user gesture. */
  requestPermission: () => Promise<boolean>;
  /** The sealing seam; production uses the real `seal`. */
  sealImpl?: (zip: Uint8Array, recipient: UploadPublicKey) => Promise<Uint8Array>;
}

/**
 * One upload attempt: request the origin permission, prepare the archive,
 * build the upload zip, seal it once and post it.
 *
 * The permission request is the first await on purpose: Firefox drops the user
 * gesture as soon as the handler awaits, and the caller's click is the only
 * chance to ask. A denied request returns immediately (no fetch); the next
 * click asks again. `prepareArchive` runs only after the permission is
 * granted, and may return null (for example when the token option needs a
 * Bandai tab that is not open).
 */
export async function sendUpload(
  prepareArchive: () => Promise<UploadArchive | null>,
  deps: UploadDeps,
): Promise<UploadOutcome> {
  if (!isUploadEnabled(deps.keys)) return { kind: "not-configured" };
  if (!(await requestPermissionSafely(deps.requestPermission))) {
    return { kind: "permission-denied" };
  }

  const archive = await prepareArchive();
  if (!archive) return { kind: "nothing-to-send" };

  let zip: Uint8Array;
  try {
    zip = buildUploadZip(archive);
  } catch (error) {
    if (error instanceof UploadTooLargeError) return { kind: "too-large" };
    if (error instanceof ExportBlockedError) return { kind: "blocked" };
    throw error;
  }

  const envelope = await (deps.sealImpl ?? seal)(zip, deps.keys[0]);
  return postEnvelope(envelope, deps);
}

async function requestPermissionSafely(request: () => Promise<boolean>): Promise<boolean> {
  try {
    return await request();
  } catch {
    return false;
  }
}

/** One retry for a network error; the sealed bytes are never rebuilt. */
export const NETWORK_RETRIES = 1;

// RequestInit's BodyInit wants an ArrayBuffer-backed view; a view over a
// SharedArrayBuffer is copied instead (same as core/envelope.ts).
function bodyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
}

/**
 * Posts one already-sealed envelope. A network error retries by re-sending the
 * same bytes; nothing here can re-seal. The response body is only read for a
 * 201 and only through `parseUploadReceipt`.
 */
export async function postEnvelope(
  envelope: Uint8Array,
  deps: Pick<UploadDeps, "origin" | "fetchImpl">,
): Promise<UploadOutcome> {
  let response: Response | null = null;
  for (let attempt = 0; attempt <= NETWORK_RETRIES && response === null; attempt += 1) {
    try {
      response = await deps.fetchImpl(uploadEndpoint(deps.origin), {
        method: "POST",
        body: bodyBytes(envelope),
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/octet-stream" },
      });
    } catch {
      // Network error: the next attempt re-sends the same sealed bytes.
    }
  }
  if (response === null) return { kind: "network" };

  if (response.status === 201) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: "bad-response" };
    }
    const receipt = parseUploadReceipt(body);
    return receipt ? { kind: "sent", receiptId: receipt.receiptId } : { kind: "bad-response" };
  }
  if (response.status === 429) return { kind: "rate-limited" };
  if (response.status === 503) return { kind: "unavailable" };
  if (response.status === 400 || response.status === 411 || response.status === 413) {
    return { kind: "invalid" };
  }
  return { kind: "failed" };
}
