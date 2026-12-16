import type { UploadPublicKey } from "../core/envelope";

/**
 * Where the extension posts uploads. Placeholder: the operator sets the real
 * origin before release. The manifest's optional host permission and the
 * runtime permission request both follow this value.
 */
export const UPLOAD_ORIGIN = "https://upload.side-6.com";

/**
 * Pinned s6up recipient keys, active first and then retiring. Until at least
 * one key is pinned this is empty: the upload UI stays hidden and no upload
 * code path runs. Tests inject keys through the upload module's seam; test
 * keys must never be added here.
 */
export const UPLOAD_KEYS: readonly UploadPublicKey[] = [];

/** Where to ask for deletion of an uploaded archive. Placeholder until release. */
export const UPLOAD_DELETION_CONTACT = "privacy@side-6.com";
