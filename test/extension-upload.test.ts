// Upload flow tests. The U0 known-answer recipient key is injected through
// sendUpload's dependency seam; the shipped config is never edited for tests.
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";

import {
  ENVELOPE_HEADER_BYTES,
  ENVELOPE_MAX_ZIP_BYTES,
  seal,
  uploadKeyId,
  type UploadPublicKey,
} from "../src/core/envelope";
import {
  buildUploadZip,
  isUploadEnabled,
  postEnvelope,
  sendUpload,
  UploadTooLargeError,
  uploadEndpoint,
  uploadOriginPattern,
  type UploadArchive,
  type UploadOutcome,
} from "../src/extension/upload";
import { UPLOAD_KEYS, UPLOAD_ORIGIN } from "../src/extension/uploadConfig";
import { buildHistoryZip, historyZipRoot, TOKEN_FILE_NAME } from "../src/extension/zip";

const vectors = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "s6up", "vectors.json"), "utf8"),
) as { kat: { recipientPrivateKey: string } };

const TOKEN = "fixture-token-value";
const MEMBERSHIP = "0000935251";
const RUN_MS = Date.UTC(2026, 7, 22, 23, 59);
const RECEIPT = "3f2b8c1e-9d4a-4b7e-8f6a-1c2d3e4f5a6b";

const FILES = new Map([
  ["manifest.json", '{"schemaVersion":2}\n'],
  ["generations/run/raw/event-history/1001.json", '{"success":{}}\n'],
]);

const KEY_ID_OFFSET = 5;
const EPH_PUB_OFFSET = KEY_ID_OFFSET + 8;
const NONCE_OFFSET = EPH_PUB_OFFSET + 65;
const TAG_BYTES = 16;
const HKDF_INFO = Buffer.from("side6-upload-v1");

function scalarKey(scalarHex: string): { privateKey: Buffer; publicKey: Uint8Array } {
  const privateKey = Buffer.from(scalarHex, "hex");
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privateKey);
  return { privateKey, publicKey: new Uint8Array(ecdh.getPublicKey()) };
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

function unzipEntries(zipped: Uint8Array): Record<string, string> {
  return Object.fromEntries(
    Object.entries(unzipSync(zipped)).map(([path, bytes]) => [path, strFromU8(bytes)]),
  );
}

function archive(includeToken: boolean): UploadArchive {
  return {
    files: FILES,
    token: TOKEN,
    membershipNumber: MEMBERSHIP,
    nowMs: RUN_MS,
    includeToken,
  };
}

function created(): Response {
  return new Response(JSON.stringify({ receiptId: RECEIPT }), { status: 201 });
}

describe("upload config", () => {
  it("pins no test key and every pinned key id matches its public key", async () => {
    const { publicKey } = scalarKey(vectors.kat.recipientPrivateKey);
    expect(
      UPLOAD_KEYS.some((key) => Buffer.from(key.publicKey).equals(Buffer.from(publicKey))),
    ).toBe(false);
    for (const key of UPLOAD_KEYS) {
      expect(Buffer.from(key.keyId)).toEqual(Buffer.from(await uploadKeyId(key.publicKey)));
    }
  });
});

describe("isUploadEnabled", () => {
  it("hides the upload when no key is pinned", () => {
    expect(isUploadEnabled([])).toBe(false);
  });

  it("enables the upload when a key is pinned", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    expect(isUploadEnabled([recipient])).toBe(true);
  });

  it("follows the shipped config by default", () => {
    expect(isUploadEnabled()).toBe(UPLOAD_KEYS.length > 0);
  });
});

describe("upload addresses", () => {
  it("derives the endpoint and the host permission from the origin", () => {
    expect(uploadEndpoint("https://example.test")).toBe("https://example.test/v1/uploads");
    expect(uploadEndpoint(UPLOAD_ORIGIN)).toBe(`${UPLOAD_ORIGIN}/v1/uploads`);
    expect(uploadOriginPattern(UPLOAD_ORIGIN)).toBe(`${UPLOAD_ORIGIN}/*`);
  });
});

describe("the separate upload zip", () => {
  const downloadEntrySets = new Map<boolean, Record<string, string>>();

  for (const downloadToken of [false, true]) {
    for (const uploadToken of [false, true]) {
      it(`download token ${downloadToken}, upload token ${uploadToken}`, async () => {
        const { recipient, privateKey, publicKey } = await uploadKey(
          vectors.kat.recipientPrivateKey,
        );
        const root = historyZipRoot(MEMBERSHIP, RUN_MS);

        const downloadEntries = unzipEntries(
          buildHistoryZip(FILES, TOKEN, MEMBERSHIP, RUN_MS, { includeToken: downloadToken }),
        );
        expect(`${root}/${TOKEN_FILE_NAME}` in downloadEntries).toBe(downloadToken);
        // The upload choice never changes the download zip.
        const earlier = downloadEntrySets.get(downloadToken);
        if (earlier) expect(downloadEntries).toEqual(earlier);
        downloadEntrySets.set(downloadToken, downloadEntries);

        const bodies: Uint8Array[] = [];
        const outcome = await sendUpload(async () => archive(uploadToken), {
          origin: UPLOAD_ORIGIN,
          keys: [recipient],
          requestPermission: async () => true,
          fetchImpl: async (_url, init) => {
            bodies.push(new Uint8Array(init.body as Uint8Array));
            return created();
          },
        });

        expect(outcome).toEqual({ kind: "sent", receiptId: RECEIPT });
        expect(bodies).toHaveLength(1);
        const uploaded = unzipEntries(decrypt(bodies[0], privateKey, publicKey));
        expect(`${root}/${TOKEN_FILE_NAME}` in uploaded).toBe(uploadToken);
        expect(uploaded[`${root}/manifest.json`]).toBe(FILES.get("manifest.json"));
      });
    }
  }
});

describe("sendUpload", () => {
  it("does nothing without a pinned key", async () => {
    const prepareArchive = vi.fn(async () => archive(false));
    const requestPermission = vi.fn(async () => true);
    const fetchImpl = vi.fn(async () => created());

    expect(
      await sendUpload(prepareArchive, {
        origin: UPLOAD_ORIGIN,
        keys: [],
        requestPermission,
        fetchImpl,
      }),
    ).toEqual({ kind: "not-configured" });
    expect(requestPermission).not.toHaveBeenCalled();
    expect(prepareArchive).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("asks for permission first; a denial fetches nothing and the next click sends", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    let allow = false;
    const requestPermission = vi.fn(async () => allow);
    const prepareArchive = vi.fn(async () => archive(false));
    const fetchImpl = vi.fn(async () => created());
    const deps = {
      origin: UPLOAD_ORIGIN,
      keys: [recipient],
      requestPermission,
      fetchImpl,
    };

    expect(await sendUpload(prepareArchive, deps)).toEqual({ kind: "permission-denied" });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(prepareArchive).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();

    allow = true;
    expect(await sendUpload(prepareArchive, deps)).toEqual({
      kind: "sent",
      receiptId: RECEIPT,
    });
    expect(requestPermission).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats a permission request that throws as denied", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    const fetchImpl = vi.fn(async () => created());

    expect(
      await sendUpload(async () => archive(false), {
        origin: UPLOAD_ORIGIN,
        keys: [recipient],
        requestPermission: async () => {
          throw new Error("no gesture");
        },
        fetchImpl,
      }),
    ).toEqual({ kind: "permission-denied" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts the sealed envelope to the exact URL without credentials or redirects", async () => {
    const { recipient, privateKey, publicKey } = await uploadKey(vectors.kat.recipientPrivateKey);
    const bodies: Uint8Array[] = [];
    const fetchImpl = vi.fn(async (_input: string, init: RequestInit) => {
      bodies.push(new Uint8Array(init.body as Uint8Array));
      return created();
    });

    const outcome = await sendUpload(async () => archive(false), {
      origin: UPLOAD_ORIGIN,
      keys: [recipient],
      requestPermission: async () => true,
      fetchImpl,
    });

    expect(outcome).toEqual({ kind: "sent", receiptId: RECEIPT });
    const [input, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(input).toBe(`${UPLOAD_ORIGIN}/v1/uploads`);
    expect(init).toMatchObject({
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/octet-stream" },
    });
    expect(Buffer.from(bodies[0].subarray(0, 4)).toString()).toBe("S6UP");
    expect(Object.keys(unzipEntries(decrypt(bodies[0], privateKey, publicKey)))).toHaveLength(
      FILES.size,
    );
  });

  it("refuses a leaking archive before sealing", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    const sealImpl = vi.fn(async () => new Uint8Array([1]));
    const fetchImpl = vi.fn(async () => created());

    const outcome = await sendUpload(
      async () => ({
        files: new Map([["manifest.json", `{"leaked":"${TOKEN}"}\n`]]),
        token: TOKEN,
        membershipNumber: MEMBERSHIP,
        nowMs: RUN_MS,
        includeToken: false,
      }),
      {
        origin: UPLOAD_ORIGIN,
        keys: [recipient],
        requestPermission: async () => true,
        fetchImpl,
        sealImpl,
      },
    );

    expect(outcome).toEqual({ kind: "blocked" });
    expect(sealImpl).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses an oversized zip before sealing", async () => {
    const big = randomBytes(ENVELOPE_MAX_ZIP_BYTES + 1).toString("base64");
    const oversized: UploadArchive = {
      files: new Map([["manifest.json", big]]),
      token: null,
      membershipNumber: MEMBERSHIP,
      nowMs: RUN_MS,
      includeToken: false,
    };

    expect(() => buildUploadZip(oversized)).toThrow(UploadTooLargeError);

    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    const sealImpl = vi.fn(async () => new Uint8Array([1]));
    const fetchImpl = vi.fn(async () => created());
    expect(
      await sendUpload(async () => oversized, {
        origin: UPLOAD_ORIGIN,
        keys: [recipient],
        requestPermission: async () => true,
        fetchImpl,
        sealImpl,
      }),
    ).toEqual({ kind: "too-large" });
    expect(sealImpl).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns nothing-to-send when the archive cannot be prepared", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    const fetchImpl = vi.fn(async () => created());

    expect(
      await sendUpload(async () => null, {
        origin: UPLOAD_ORIGIN,
        keys: [recipient],
        requestPermission: async () => true,
        fetchImpl,
      }),
    ).toEqual({ kind: "nothing-to-send" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("postEnvelope responses", () => {
  const cases: Array<{ status: number; body: string; expected: UploadOutcome }> = [
    {
      status: 201,
      body: JSON.stringify({ receiptId: RECEIPT }),
      expected: { kind: "sent", receiptId: RECEIPT },
    },
    {
      status: 201,
      body: JSON.stringify({ receiptId: "not-a-uuid" }),
      expected: { kind: "bad-response" },
    },
    { status: 201, body: JSON.stringify({}), expected: { kind: "bad-response" } },
    { status: 201, body: "not json", expected: { kind: "bad-response" } },
    { status: 201, body: "[]", expected: { kind: "bad-response" } },
    { status: 429, body: "", expected: { kind: "rate-limited" } },
    { status: 503, body: "", expected: { kind: "unavailable" } },
    { status: 400, body: "", expected: { kind: "invalid" } },
    { status: 411, body: "", expected: { kind: "invalid" } },
    { status: 413, body: "", expected: { kind: "invalid" } },
    { status: 500, body: "", expected: { kind: "failed" } },
  ];

  it.each(cases)("maps HTTP $status ($body)", async ({ status, body, expected }) => {
    expect(
      await postEnvelope(new Uint8Array([1, 2, 3]), {
        origin: UPLOAD_ORIGIN,
        fetchImpl: async () => new Response(body, { status }),
      }),
    ).toEqual(expected);
  });
});

describe("network errors", () => {
  it("retries with the same sealed bytes and never re-seals", async () => {
    const { recipient } = await uploadKey(vectors.kat.recipientPrivateKey);
    const bodies: Uint8Array[] = [];
    let calls = 0;
    const fetchImpl = vi.fn(async (_input: string, init: RequestInit) => {
      calls += 1;
      bodies.push(new Uint8Array(init.body as Uint8Array));
      if (calls === 1) throw new TypeError("network down");
      return created();
    });
    const sealImpl = vi.fn(async (zip: Uint8Array, key: UploadPublicKey) => seal(zip, key));

    expect(
      await sendUpload(async () => archive(false), {
        origin: UPLOAD_ORIGIN,
        keys: [recipient],
        requestPermission: async () => true,
        fetchImpl,
        sealImpl,
      }),
    ).toEqual({ kind: "sent", receiptId: RECEIPT });

    expect(sealImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(Buffer.from(bodies[0])).toEqual(Buffer.from(bodies[1]));
  });

  it("gives up after one retry", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("network down");
    });
    expect(await postEnvelope(new Uint8Array([1]), { origin: UPLOAD_ORIGIN, fetchImpl })).toEqual({
      kind: "network",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
