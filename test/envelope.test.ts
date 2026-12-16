// The fixture is a byte-identical copy of the Go implementation's vectors:
// apps/go-backend/bandaihistorysync/testdata/s6up/vectors.json in the
// side-6.com repository. The vectors are synthetic.
import { createDecipheriv, createECDH, createHash, hkdfSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ENVELOPE_HEADER_BYTES,
  ENVELOPE_MAX_ZIP_BYTES,
  seal,
  sealWithForTest,
  uploadKeyId,
  type UploadPublicKey,
} from "../src/core/envelope";

interface S6upKnownAnswer {
  recipientPrivateKey: string;
  ephemeralPrivateKey: string;
  nonce: string;
  plaintext: string;
  envelope: string;
}

interface S6upNegative {
  name: string;
  envelope: string;
}

interface S6upVectors {
  kat: S6upKnownAnswer;
  negative: S6upNegative[];
}

const HEX = /^(?:[0-9a-f]{2})+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hexField(source: Record<string, unknown>, field: string): string {
  const value = source[field];
  if (typeof value !== "string" || !HEX.test(value)) {
    throw new Error(`vectors.json: ${field} is not a lowercase hex string`);
  }
  return value;
}

function parseVectors(value: unknown): S6upVectors {
  if (!isRecord(value) || !isRecord(value.kat) || !Array.isArray(value.negative)) {
    throw new Error("vectors.json: want {kat, negative}");
  }

  const kat = value.kat;
  const negative = value.negative.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.name !== "string") {
      throw new Error(`vectors.json: negative[${index}] is malformed`);
    }
    return {
      name: entry.name,
      envelope: hexField(entry, "envelope"),
    };
  });

  return {
    kat: {
      recipientPrivateKey: hexField(kat, "recipientPrivateKey"),
      ephemeralPrivateKey: hexField(kat, "ephemeralPrivateKey"),
      nonce: hexField(kat, "nonce"),
      plaintext: hexField(kat, "plaintext"),
      envelope: hexField(kat, "envelope"),
    },
    negative,
  };
}

const vectors = parseVectors(
  JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "s6up", "vectors.json"), "utf8")),
);

const KEY_ID_OFFSET = 5;
const EPH_PUB_OFFSET = KEY_ID_OFFSET + 8;
const NONCE_OFFSET = EPH_PUB_OFFSET + 65;
const TAG_BYTES = 16;
const HKDF_INFO = Buffer.from("side6-upload-v1");

function bytes(value: string): Buffer {
  return Buffer.from(value, "hex");
}

// The private scalar's public point, via Node's OpenSSL binding.
function scalarKey(scalarHex: string): { privateKey: Buffer; publicKey: Uint8Array } {
  const privateKey = bytes(scalarHex);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privateKey);
  return { privateKey, publicKey: new Uint8Array(ecdh.getPublicKey()) };
}

async function importPrivateKey(scalarHex: string): Promise<CryptoKey> {
  const { publicKey } = scalarKey(scalarHex);
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: bytes(scalarHex).toString("base64url"),
    x: Buffer.from(publicKey.subarray(1, 33)).toString("base64url"),
    y: Buffer.from(publicKey.subarray(33, 65)).toString("base64url"),
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveBits",
  ]);
}

async function uploadKey(scalarHex: string): Promise<{
  recipient: UploadPublicKey;
  privateKey: Buffer;
  publicKey: Uint8Array;
}> {
  const { privateKey, publicKey } = scalarKey(scalarHex);
  return {
    recipient: { keyId: await uploadKeyId(publicKey), publicKey },
    privateKey,
    publicKey,
  };
}

// An independent opener: Node's ECDH, HKDF and AES-256-GCM, not WebCrypto.
function decrypt(
  envelope: Uint8Array,
  recipientPrivateKey: Buffer,
  recipientPublicKey: Uint8Array,
): Buffer {
  if (envelope.length < ENVELOPE_HEADER_BYTES + TAG_BYTES) {
    throw new Error("envelope is too short");
  }

  const header = envelope.subarray(0, ENVELOPE_HEADER_BYTES);
  const ephemeralPublic = envelope.subarray(EPH_PUB_OFFSET, NONCE_OFFSET);
  const nonce = envelope.subarray(NONCE_OFFSET, ENVELOPE_HEADER_BYTES);
  const ciphertext = envelope.subarray(ENVELOPE_HEADER_BYTES, envelope.length - TAG_BYTES);
  const tag = envelope.subarray(envelope.length - TAG_BYTES);

  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(recipientPrivateKey);
  const shared = ecdh.computeSecret(ephemeralPublic);

  const salt = Buffer.concat([ephemeralPublic, recipientPublicKey]);
  const key = Buffer.from(hkdfSync("sha256", shared, salt, HKDF_INFO, 32));

  const decipher = createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

describe("uploadKeyId", () => {
  it("is the first 8 bytes of SHA-256 of the public key", async () => {
    const { publicKey } = scalarKey("33".repeat(32));
    const expected = createHash("sha256").update(publicKey).digest().subarray(0, 8);
    expect(Buffer.from(await uploadKeyId(publicKey))).toEqual(expected);
  });
});

describe("s6up known-answer vector", () => {
  it("reproduces the Go envelope byte for byte and opens to the plaintext", async () => {
    const { recipient, privateKey, publicKey } = await uploadKey(vectors.kat.recipientPrivateKey);
    const ephemeral = scalarKey(vectors.kat.ephemeralPrivateKey);
    const ephemeralPrivate = await importPrivateKey(vectors.kat.ephemeralPrivateKey);
    const nonce = bytes(vectors.kat.nonce);
    const plaintext = bytes(vectors.kat.plaintext);

    const sealed = await sealWithForTest(
      plaintext,
      recipient,
      ephemeralPrivate,
      ephemeral.publicKey,
      nonce,
    );

    expect(Buffer.from(sealed).toString("hex")).toBe(vectors.kat.envelope);
    expect(decrypt(sealed, privateKey, publicKey)).toEqual(plaintext);
  });
});

describe("seal", () => {
  it("uses a fresh ephemeral key and nonce every call and opens to the zip", async () => {
    const { recipient, privateKey, publicKey } = await uploadKey("11".repeat(32));
    const zip = new TextEncoder().encode("a zip's bytes");

    const first = await seal(zip, recipient);
    const second = await seal(zip, recipient);

    for (const envelope of [first, second]) {
      expect(Buffer.from(envelope.subarray(0, 4)).toString()).toBe("S6UP");
      expect(envelope[4]).toBe(0x01);
      expect(Buffer.from(envelope.subarray(KEY_ID_OFFSET, EPH_PUB_OFFSET))).toEqual(
        Buffer.from(recipient.keyId),
      );
      expect(envelope[EPH_PUB_OFFSET]).toBe(0x04);
      expect(envelope.length).toBe(ENVELOPE_HEADER_BYTES + zip.length + TAG_BYTES);
      expect(decrypt(envelope, privateKey, publicKey)).toEqual(Buffer.from(zip));
    }

    expect(Buffer.from(first.subarray(EPH_PUB_OFFSET, NONCE_OFFSET))).not.toEqual(
      Buffer.from(second.subarray(EPH_PUB_OFFSET, NONCE_OFFSET)),
    );
    expect(Buffer.from(first.subarray(NONCE_OFFSET, ENVELOPE_HEADER_BYTES))).not.toEqual(
      Buffer.from(second.subarray(NONCE_OFFSET, ENVELOPE_HEADER_BYTES)),
    );
  });

  it("refuses a zip over the envelope limit", async () => {
    const { recipient } = await uploadKey("22".repeat(32));
    await expect(seal(new Uint8Array(ENVELOPE_MAX_ZIP_BYTES + 1), recipient)).rejects.toThrow(
      /s6up limit/,
    );
  });

  it("refuses a key id that does not match the public key", async () => {
    const { recipient } = await uploadKey("44".repeat(32));
    const keyId = new Uint8Array(recipient.keyId);
    keyId[0] ^= 0xff;
    await expect(seal(new Uint8Array(1), { ...recipient, keyId })).rejects.toThrow(
      /key id does not match/,
    );
  });

  it("refuses compressed and short public keys", async () => {
    const { recipient } = await uploadKey("55".repeat(32));
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.alloc(32, 0x66));
    const compressed = new Uint8Array(ecdh.getPublicKey(undefined, "compressed"));
    const short = recipient.publicKey.subarray(0, 64);

    expect(compressed.length).toBe(33);
    await expect(
      seal(new Uint8Array(1), {
        keyId: await uploadKeyId(compressed),
        publicKey: compressed,
      }),
    ).rejects.toThrow(/uncompressed/);
    await expect(
      seal(new Uint8Array(1), {
        keyId: await uploadKeyId(short),
        publicKey: short,
      }),
    ).rejects.toThrow(/uncompressed/);
  });
});

describe("s6up negative vectors", () => {
  it.each(vectors.negative)("$name does not open", (vector) => {
    const { privateKey, publicKey } = scalarKey(vectors.kat.recipientPrivateKey);
    expect(() => decrypt(bytes(vector.envelope), privateKey, publicKey)).toThrow();
  });
});
