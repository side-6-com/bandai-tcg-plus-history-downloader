import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { downloadHistory } from "../src/core/download";
import type { FetchLike } from "../src/core/types";
import { createNodeStorage } from "../src/node/storage";
import { createMemoryStorage } from "../src/extension/memoryStorage";
import { buildHistoryZip } from "../src/extension/zip";

const fixtures = join(import.meta.dirname, "fixtures");
const FIXED_NOW = Date.parse("2026-08-22T12:00:00.000Z");
const GENERATION = "extension-run";
const TOKEN = "fixture-token-value";

function fixture(path: string): string {
  return readFileSync(join(fixtures, path), "utf8");
}

function jsonResponse(
  body: string,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function fixtureFetch(): FetchLike {
  return async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/user/my/event") {
      const game = url.searchParams.get("game_title_id");
      const path = `raw/my-events/game-${game}/page-0.json`;
      if (url.searchParams.get("offset") === "0" && existsSync(join(fixtures, path))) {
        return jsonResponse(fixture(path));
      }
      // Games without a committed fixture have no events for this account.
      return jsonResponse(JSON.stringify({ success: { code: 200, events: [], total: 0 } }));
    }
    const detail = url.pathname.match(/^\/api\/user\/my\/event\/(\d+)$/);
    if (detail) {
      return jsonResponse(fixture(`raw/my-event-details/${detail[1]}.json`));
    }
    const history = url.pathname.match(/^\/api\/user\/event\/(\d+)\/history$/);
    if (history) {
      return jsonResponse(fixture(`raw/event-history/${history[1]}.json`));
    }
    const deck = url.pathname.match(/^\/api\/user\/event\/deck\/(\d+)$/);
    if (deck) {
      if (deck[1] === "1001") return jsonResponse(fixture("raw/event-decks/1001.json"));
      if (deck[1] === "1002") return jsonResponse(fixture("raw/event-decks/none.json"));
      return jsonResponse(JSON.stringify({ error: { code: 404 } }), 404);
    }
    const standing = url.pathname.match(/^\/api\/user\/event\/(\d+)\/standing$/);
    if (standing) {
      if (standing[1] === "1001") {
        const bracket = url.searchParams.get("is_bracket_single") === "true";
        return jsonResponse(fixture(`raw/event-standings/${bracket ? "bracket" : "swiss"}.json`));
      }
      return jsonResponse(JSON.stringify({ error: { code: 400 } }), 400);
    }
    throw new Error(`unmocked Bandai request: ${request.method} ${url.pathname}`);
  };
}

async function readTree(root: string, prefix = ""): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      for (const [nested, contents] of await readTree(root, path)) {
        files.set(nested, contents);
      }
    } else {
      files.set(path, await readFile(join(root, path), "utf8"));
    }
  }
  return files;
}

const options = {
  authToken: TOKEN,
  generation: GENERATION,
  now: () => FIXED_NOW,
  config: { requestIntervalMs: 0, timeoutMs: 1_000, gameTitleIDs: [15, 16] },
};

describe("extension storage and zip", () => {
  it(
    "matches a node-storage fixture run and round-trips it through the zip",
    async () => {
      const memory = createMemoryStorage();
      const memoryResult = await downloadHistory({
        ...options,
        fetch: fixtureFetch(),
        storage: memory,
      });

      const root = await mkdtemp(join(tmpdir(), "bandai-extension-"));
      try {
        const nodeResult = await downloadHistory({
          ...options,
          fetch: fixtureFetch(),
          storage: createNodeStorage(root),
        });
        const nodeFiles = await readTree(root);

        expect(memoryResult.manifest).toEqual(nodeResult.manifest);
        expect([...memory.files.keys()].sort()).toEqual([...nodeFiles.keys()].sort());
        for (const [path, contents] of memory.files) {
          expect(nodeFiles.get(path)).toBe(contents);
        }

        expect(memory.files.has("manifest.json")).toBe(true);
        expect(
          memory.files.has(
            `generations/${GENERATION}/raw/event-decks/1001.json`,
          ),
        ).toBe(true);
        expect(
          memory.files.has(
            `generations/${GENERATION}/raw/event-history/1004.json`,
          ),
        ).toBe(true);

        const zipped = buildHistoryZip(memory.files, TOKEN, "0000935251", FIXED_NOW);
        const unzipped = unzipSync(zipped);
        const zipRoot = "0000935251/bandai-tcg-history-2026-08-22";
        expect(Object.keys(unzipped).sort()).toEqual(
          [...memory.files.keys()].map((path) => `${zipRoot}/${path}`).sort(),
        );
        for (const [path, contents] of memory.files) {
          expect(strFromU8(unzipped[`${zipRoot}/${path}`])).toBe(contents);
          expect(nodeFiles.get(path)).toBe(strFromU8(unzipped[`${zipRoot}/${path}`]));
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
    20_000,
  );
});
