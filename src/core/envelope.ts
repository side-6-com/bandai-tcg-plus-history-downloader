/**
 * The s6up v1 upload envelope, sealed with WebCrypto only.
 *
 *   "S6UP"(4) | version=0x01(1) | keyId(8) | ephPub(65) | nonce(12) | ciphertext||tag(16)
 *
 * The first 90 bytes are the header, and they are the AES-GCM AAD. The AES-256
 * key comes from an ephemeral P-256 ECDH exchange with the recipient's pinned
 * upload key (HKDF-SHA256, salt = ephPub||recipientPub, info "side6-upload-v1").
 * This is the byte-for-byte counterpart of the Go `sealWith` in
 * `apps/go-backend/bandaihistorysync/envelope.go`.
 */

export const ENVELOPE_HEADER_BYTES = 90;
export const ENVELOPE_MAX_BYTES = 25 * 1024 * 1024;
export const ENVELOPE_MIN_BYTES = ENVELOPE_HEADER_BYTES + 16;
export const ENVELOPE_MAX_ZIP_BYTES = ENVELOPE_MAX_BYTES - ENVELOPE_MIN_BYTES;

const MAGIC = new TextEncoder().encode("S6UP");
const VERSION = 0x01;
const KEY_ID_BYTES = 8;
const NONCE_BYTES = 12;
const PUBLIC_KEY_BYTES = 65;
const UNCOMPRESSED_POINT = 0x04;
const HKDF_INFO = new TextEncoder().encode("side6-upload-v1");

const KEY_ID_OFFSET = MAGIC.length + 1;
const EPH_PUB_OFFSET = KEY_ID_OFFSET + KEY_ID_BYTES;
const NONCE_OFFSET = EPH_PUB_OFFSET + PUBLIC_KEY_BYTES;

/** A pinned upload key: the SEC1 public point and its 8-byte fingerprint. */
export type UploadPublicKey = {
  keyId: Uint8Array;
  publicKey: Uint8Array;
};

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

// WebCrypto's BufferSource wants a view over a real ArrayBuffer; a view over a
// SharedArrayBuffer is copied instead.
function bufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
}

/** The envelope keyId: the first 8 bytes of SHA-256 of the SEC1 public key. */
export async function uploadKeyId(publicKey: Uint8Array): Promise<Uint8Array> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bufferSource(publicKey)));
  return digest.slice(0, KEY_ID_BYTES);
}

async function checkRecipient(recipient: UploadPublicKey): Promise<void> {
  if (
    recipient.publicKey.length !== PUBLIC_KEY_BYTES ||
    recipient.publicKey[0] !== UNCOMPRESSED_POINT
  ) {
    throw new Error("upload key: want an uncompressed P-256 public key (65 bytes, 0x04...)");
  }

  const keyId = await uploadKeyId(recipient.publicKey);
  if (
    recipient.keyId.length !== KEY_ID_BYTES ||
    !recipient.keyId.every((byte, index) => byte === keyId[index])
  ) {
    throw new Error("upload key: the key id does not match the public key");
  }
}

/**
 * Seals a zip to the recipient with a fresh ephemeral key and nonce on every
 * call. The result is an s6up v1 envelope.
 */
export async function seal(zip: Uint8Array, recipient: UploadPublicKey): Promise<Uint8Array> {
  if (zip.length > ENVELOPE_MAX_ZIP_BYTES) {
    throw new Error(
      `zip is ${zip.length} bytes, over the ${ENVELOPE_MAX_ZIP_BYTES}-byte s6up limit`,
    );
  }

  await checkRecipient(recipient);

  // The private half stays non-extractable; WebCrypto always lets the public
  // half be exported.
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
  const ephemeralPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", ephemeral.publicKey),
  );
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));

  return sealWith(zip, recipient, ephemeral.privateKey, ephemeralPublicRaw, nonce);
}

// The deterministic sealing seam: seal supplies a fresh ephemeral key and
// nonce, tests supply the committed known-answer values.
async function sealWith(
  zip: Uint8Array,
  recipient: UploadPublicKey,
  ephemeralPrivate: CryptoKey,
  ephemeralPublicRaw: Uint8Array,
  nonce: Uint8Array,
): Promise<Uint8Array> {
  if (nonce.length !== NONCE_BYTES) {
    throw new Error(`nonce is ${nonce.length} bytes, want ${NONCE_BYTES}`);
  }

  if (zip.length > ENVELOPE_MAX_ZIP_BYTES) {
    throw new Error(
      `zip is ${zip.length} bytes, over the ${ENVELOPE_MAX_ZIP_BYTES}-byte s6up limit`,
    );
  }

  if (
    ephemeralPublicRaw.length !== PUBLIC_KEY_BYTES ||
    ephemeralPublicRaw[0] !== UNCOMPRESSED_POINT
  ) {
    throw new Error("ephemeral public key: want 65 bytes starting with 0x04");
  }

  const recipientKey = await crypto.subtle.importKey(
    "raw",
    bufferSource(recipient.publicKey),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  // 32-byte big-endian X coordinate, matching Go's PrivateKey.ECDH.
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: recipientKey }, ephemeralPrivate, 256),
  );

  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
  const salt = concat(bufferSource(ephemeralPublicRaw), bufferSource(recipient.publicKey));
  const aesKeyBytes = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info: bufferSource(HKDF_INFO) },
    hkdfKey,
    256,
  );
  const aesKey = await crypto.subtle.importKey("raw", aesKeyBytes, "AES-GCM", false, ["encrypt"]);

  const keyId = await uploadKeyId(recipient.publicKey);

  const header = new Uint8Array(ENVELOPE_HEADER_BYTES);
  header.set(MAGIC, 0);
  header[MAGIC.length] = VERSION;
  header.set(keyId, KEY_ID_OFFSET);
  header.set(ephemeralPublicRaw, EPH_PUB_OFFSET);
  header.set(nonce, NONCE_OFFSET);

  // WebCrypto and Go's gcm.Seal both emit ciphertext||tag.
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: bufferSource(nonce),
        additionalData: header,
        tagLength: 128,
      },
      aesKey,
      bufferSource(zip),
    ),
  );

  return concat(header, ciphertext);
}

/** The test-only seam: `sealWith` with a fixed ephemeral key and nonce. */
export { sealWith as sealWithForTest };
