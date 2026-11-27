import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";

import {
  assertNoTokenLeak,
  buildHistoryZip,
  ExportBlockedError,
  historyZipRoot,
  TOKEN_FILE_NAME,
  tokenFileContents,
  zipFileName,
} from "../src/extension/zip";

const TOKEN = "fixture-token-value";
const MEMBERSHIP = "0000935251";
const RUN_MS = Date.UTC(2026, 7, 22, 23, 59);

describe("buildHistoryZip", () => {
  it("round-trips the in-memory files under the membership run folder", () => {
    const files = new Map([
      ["manifest.json", '{"schemaVersion":2}\n'],
      ["generations/run/raw/event-history/1001.json", '{"success":{}}\n'],
      ["generations/run/raw/event-decks/1001.json", '{"deck":1}\n'],
    ]);

    const zipped = buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS);
    const unzipped = unzipSync(zipped);
    const root = `${MEMBERSHIP}/bandai-tcg-history-2026-08-22`;

    expect(root).toBe(historyZipRoot(MEMBERSHIP, RUN_MS));
    expect(Object.keys(unzipped).sort()).toEqual(
      [...files.keys()].map((path) => `${root}/${path}`).sort(),
    );
    for (const [path, contents] of files) {
      expect(strFromU8(unzipped[`${root}/${path}`])).toBe(contents);
    }
  });

  it("names the download by membership number and UTC date", () => {
    expect(zipFileName(MEMBERSHIP, RUN_MS)).toBe("bandai-tcg-history-0000935251-2026-08-22.zip");
  });

  it("rejects a membership number that is not digits", () => {
    expect(() => zipFileName("../0000935251", RUN_MS)).toThrow(/invalid membership/);
    expect(() => buildHistoryZip(new Map(), TOKEN, "abc", RUN_MS)).toThrow(/invalid membership/);
  });

  it("blocks the export when any entry contains the token", () => {
    const files = new Map([
      ["manifest.json", '{"ok":true}\n'],
      ["generations/run/raw/my-events/game-15/page-0.json", `prefix ${TOKEN} suffix`],
    ]);

    expect(() => assertNoTokenLeak(files, TOKEN)).toThrow(ExportBlockedError);
    expect(() => buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS)).toThrow(/export blocked/);

    try {
      buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS);
    } catch (error) {
      expect(error).toBeInstanceOf(ExportBlockedError);
      expect((error as Error).message).not.toContain(TOKEN);
    }
  });

  it("blocks tokens escaped in JSON or present in entry names", () => {
    const token = 'fixture"token';
    const escaped = new Map([["manifest.json", JSON.stringify({ value: token })]]);
    const inName = new Map([[`raw/${token}.json`, "{}"]]);

    expect(() => buildHistoryZip(escaped, token, MEMBERSHIP, RUN_MS)).toThrow(ExportBlockedError);
    expect(() => buildHistoryZip(inName, token, MEMBERSHIP, RUN_MS)).toThrow(ExportBlockedError);
  });

  it("ignores the guard when no token is supplied", () => {
    const files = new Map([["manifest.json", "anything"]]);
    expect(() => assertNoTokenLeak(files, "")).not.toThrow();
    expect(buildHistoryZip(files, "", MEMBERSHIP, RUN_MS)).toBeInstanceOf(Uint8Array);
  });

  it("adds the credential file only when explicitly requested", () => {
    const files = new Map([["manifest.json", '{"schemaVersion":2}\n']]);
    const root = historyZipRoot(MEMBERSHIP, RUN_MS);

    const without = unzipSync(buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS));
    expect(without[`${root}/${TOKEN_FILE_NAME}`]).toBeUndefined();

    const withToken = unzipSync(
      buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS, {
        includeToken: true,
      }),
    );
    expect(JSON.parse(strFromU8(withToken[`${root}/${TOKEN_FILE_NAME}`]))).toEqual({
      schemaVersion: 1,
      token: TOKEN,
      membershipNumber: MEMBERSHIP,
      exportedAt: "2026-08-22T23:59:00.000Z",
    });
  });

  it("still blocks a leaked token when the credential file is included", () => {
    const files = new Map([["manifest.json", `{"leaked":"${TOKEN}"}\n`]]);
    expect(() => buildHistoryZip(files, TOKEN, MEMBERSHIP, RUN_MS, { includeToken: true })).toThrow(
      ExportBlockedError,
    );
  });

  it("refuses to include a missing token", () => {
    expect(() =>
      buildHistoryZip(new Map(), null, MEMBERSHIP, RUN_MS, {
        includeToken: true,
      }),
    ).toThrow(/no session token/);
  });
});

describe("tokenFileContents", () => {
  it("is stable JSON with a schema version and matching membership", () => {
    expect(JSON.parse(tokenFileContents(TOKEN, MEMBERSHIP, RUN_MS))).toEqual({
      schemaVersion: 1,
      token: TOKEN,
      membershipNumber: MEMBERSHIP,
      exportedAt: "2026-08-22T23:59:00.000Z",
    });
    expect(() => tokenFileContents(TOKEN, "abc", RUN_MS)).toThrow(/invalid membership/);
  });
});
