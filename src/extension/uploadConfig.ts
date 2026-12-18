import type { UploadPublicKey } from "../core/envelope";

/**
 * The upload service environments this extension can be built for. The
 * production build is the default; `UPLOAD_ENV=staging pnpm build:extension`
 * rewrites `UPLOAD_ENV` below in the emitted output (the keys and origin are
 * compile-time trust anchors, so the choice is made at build time).
 */
export type UploadEnvironmentName = "production" | "staging";

export interface UploadEnvironment {
  /** Upload service origins, primary first; uploads go to the first. */
  origins: readonly string[];
  /** Pinned s6up recipient keys, active first and then retiring. */
  keys: readonly UploadPublicKey[];
}

function hexBytes(hex: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) throw new Error(`upload key id is not hex: "${hex}"`);
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

export const UPLOAD_ENVIRONMENTS: Record<UploadEnvironmentName, UploadEnvironment> = {
  production: {
    origins: ["https://upload.side-6.com"],
    keys: [
      {
        keyId: hexBytes("acab993b3cdf4f9b"),
        publicKey: base64Bytes(
          "BKIPH+H5aiCWbdWmMSgqCaHst60r6Ape18p9R4q/bq1jpfkJJw+99SKzG9WRc8P0NonI3kpXVDdoa/hiG0YF4As=",
        ),
      },
    ],
  },
  staging: {
    origins: ["https://upload-staging.side-6.com"],
    keys: [
      {
        keyId: hexBytes("d8869cf1c30efc51"),
        publicKey: base64Bytes(
          "BJvEnixu2GVGYEA1KH28G98fqVHMc9IC1/5Y4/wM3r5GPFG3pCX57Nib9h2PlsottLx+ltCtPKrJcrPF1DHTm/k=",
        ),
      },
    ],
  },
};

// scripts/build-extension.mjs rewrites the value below for a staging build;
// keep the statement on one line and in this exact shape.
export const UPLOAD_ENV: UploadEnvironmentName = "production";

export const UPLOAD_ORIGINS = UPLOAD_ENVIRONMENTS[UPLOAD_ENV].origins;

/** The primary origin: where uploads are sent and permission is requested. */
export const UPLOAD_ORIGIN = UPLOAD_ORIGINS[0];

export const UPLOAD_KEYS = UPLOAD_ENVIRONMENTS[UPLOAD_ENV].keys;

/** Where to ask for deletion of an uploaded archive. */
export const UPLOAD_DELETION_CONTACT = "privacy@side-6.com";
