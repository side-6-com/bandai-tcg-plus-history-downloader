import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";

import {
  assertNoTokenLeak,
  buildHistoryZip,
  ExportBlockedError,
  zipFileName,
} from "../src/extension/zip";

const TOKEN = "fixture-token-value";

describe("buildHistoryZip", () => {
  it("round-trips the in-memory files through fflate", () => {
    const files = new Map([
      ["manifest.json", '{"schemaVersion":2}\n'],
      ["generations/run/raw/event-history/1001.json", '{"success":{}}\n'],
      ["generations/run/raw/event-decks/1001.json", '{"deck":1}\n'],
    ]);

    const zipped = buildHistoryZip(files, TOKEN);
    const unzipped = unzipSync(zipped);

    expect(Object.keys(unzipped).sort()).toEqual([...files.keys()].sort());
    for (const [path, contents] of files) {
      expect(strFromU8(unzipped[path])).toBe(contents);
    }
  });

  it("names the download by UTC date", () => {
    expect(zipFileName(Date.UTC(2026, 7, 22, 23, 59))).toBe(
      "bandai-tcg-history-2026-08-22.zip",
    );
  });

  it("blocks the export when any entry contains the token", () => {
    const files = new Map([
      ["manifest.json", '{"ok":true}\n'],
      ["generations/run/raw/my-events/game-15/page-0.json", `prefix ${TOKEN} suffix`],
    ]);

    expect(() => assertNoTokenLeak(files, TOKEN)).toThrow(ExportBlockedError);
    expect(() => buildHistoryZip(files, TOKEN)).toThrow(/export blocked/);

    try {
      buildHistoryZip(files, TOKEN);
    } catch (error) {
      expect(error).toBeInstanceOf(ExportBlockedError);
      expect((error as Error).message).not.toContain(TOKEN);
    }
  });

  it("blocks tokens escaped in JSON or present in entry names", () => {
    const token = 'fixture"token';
    const escaped = new Map([["manifest.json", JSON.stringify({ value: token })]]);
    const inName = new Map([[`raw/${token}.json`, "{}"]]);

    expect(() => buildHistoryZip(escaped, token)).toThrow(ExportBlockedError);
    expect(() => buildHistoryZip(inName, token)).toThrow(ExportBlockedError);
  });

  it("ignores the guard when no token is supplied", () => {
    const files = new Map([["manifest.json", "anything"]]);
    expect(() => assertNoTokenLeak(files, "")).not.toThrow();
    expect(buildHistoryZip(files, "")).toBeInstanceOf(Uint8Array);
  });
});
