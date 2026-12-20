import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { downloadHistory } from "../src/core/download";
import type { FetchLike } from "../src/core/types";
import {
  createIndexedDBStore,
  createPersistentStorage,
  summarizeSavedRun,
} from "../src/extension/savedRun";
import { buildHistoryZip, ExportBlockedError } from "../src/extension/zip";

const fixtures = join(import.meta.dirname, "fixtures");
const fixture = (p: string) => readFileSync(join(fixtures, p), "utf8");
const json = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });

function fixtureFetch(failPaths: string[] = []): FetchLike {
  return async (request) => {
    const url = new URL(request.url);
    if (failPaths.includes(url.pathname)) return json("{}", 500);
    if (url.pathname === "/api/user/my/event") {
      const game = url.searchParams.get("game_title_id");
      if (game !== "15" && game !== "16") {
        // No fixture for this game title: the account has no events there.
        return json(JSON.stringify({ success: { code: 200, events: [], total: 0 } }));
      }
      return json(fixture(`raw/my-events/game-${game}/page-0.json`));
    }
    let m = url.pathname.match(/^\/api\/user\/my\/event\/(\d+)$/);
    if (m) return json(fixture(`raw/my-event-details/${m[1]}.json`));
    m = url.pathname.match(/^\/api\/user\/event\/(\d+)\/history$/);
    if (m) return json(fixture(`raw/event-history/${m[1]}.json`));
    m = url.pathname.match(/^\/api\/user\/event\/deck\/(\d+)$/);
    if (m) return m[1] === "1001" ? json(fixture("raw/event-decks/1001.json")) : json("{}", 404);
    if (/^\/api\/user\/event\/\d+\/standing$/.test(url.pathname)) return json("{}", 404);
    throw new Error(`unmocked ${url.pathname}`);
  };
}

const ACCOUNT = "0000000001";
const OTHER_ACCOUNT = "0000000002";

const options = {
  authToken: "fixture-token-value",
  generation: "run",
  now: () => 1_800_000_000_000,
  config: { requestIntervalMs: 0, maxAttempts: 1, gameTitleIDs: [15, 16] },
};

describe("saved run in IndexedDB", () => {
  it("isolates the same paths and deletes files only for the selected account", async () => {
    const database = await createIndexedDBStore(new IDBFactory());
    const first = database.forAccount(ACCOUNT);
    const second = database.forAccount(OTHER_ACCOUNT);
    await first.put("manifest.json", "first");
    expect((await second.loadAll()).size).toBe(0);
    await second.put("manifest.json", "second");
    expect(await first.loadAll()).toEqual(new Map([["manifest.json", "first"]]));
    expect(await second.loadAll()).toEqual(new Map([["manifest.json", "second"]]));
    await second.clear();
    expect((await second.loadAll()).size).toBe(0);
    expect(await first.loadAll()).toEqual(new Map([["manifest.json", "first"]]));
  });

  it("purges accounts independently based on their last write", async () => {
    const database = await createIndexedDBStore(new IDBFactory());
    const first = database.forAccount(ACCOUNT);
    const second = database.forAccount(OTHER_ACCOUNT);
    const clock = vi.spyOn(Date, "now");
    const day = 24 * 60 * 60 * 1000;
    const start = Date.now();
    try {
      clock.mockReturnValue(start);
      await first.put("manifest.json", "first");
      await second.put("manifest.json", "second");
      clock.mockReturnValue(start + day * 10);
      await second.put("raw/event.json", "second");
    } finally {
      clock.mockRestore();
    }
    expect(await database.purgeExpired(30 * day, start + 29 * day)).toEqual(new Set());
    expect(await database.purgeExpired(30 * day, start + 31 * day)).toEqual(new Set([ACCOUNT]));
    expect((await first.loadAll()).size).toBe(0);
    expect((await second.loadAll()).size).toBe(2);
  });

  it("leaves legacy files unassigned until their retention period expires", async () => {
    const factory = new IDBFactory();
    const open = (version: number) => new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open("bandai-tcg-history", version);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const raw = await open(1);
    const tx = raw.transaction("files", "readwrite");
    tx.objectStore("files").put("legacy", "manifest.json");
    await new Promise((r) => (tx.oncomplete = r));
    raw.close();

    const database = await createIndexedDBStore(factory);
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    expect(await database.purgeExpired(30 * day, now)).toEqual(new Set());
    expect((await database.forAccount(ACCOUNT).loadAll()).size).toBe(0);
    expect((await database.forAccount(OTHER_ACCOUNT).loadAll()).size).toBe(0);
    const upgraded = await open(2);
    const legacyFiles = () => new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = upgraded.transaction("files").objectStore("files").getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    expect(await legacyFiles()).toContain("manifest.json");
    await database.purgeExpired(30 * day, now + 31 * day);
    expect(await legacyFiles()).toEqual([]);
    upgraded.close();
  });

  it("lets an interrupted download resume from what the browser kept", async () => {
    const factory = new IDBFactory();
    const store = (await createIndexedDBStore(factory)).forAccount(ACCOUNT);

    const first = createPersistentStorage(store, new Map(), options.authToken);
    const interrupted = await downloadHistory({
      ...options,
      fetch: fixtureFetch(["/api/user/event/1003/history"]),
      storage: first,
    });
    expect(interrupted.complete).toBe(false);

    // A new page load: a fresh store handle on the same database.
    const database = await createIndexedDBStore(factory);
    expect(summarizeSavedRun(await database.forAccount(OTHER_ACCOUNT).loadAll())).toBeNull();
    const reopened = database.forAccount(ACCOUNT);
    const summary = summarizeSavedRun(await reopened.loadAll());
    expect(summary).not.toBeNull();
    expect(summary!.complete).toBe(false);
    expect(summary!.events).toBe(4);
    expect(summary!.eventsComplete).toBe(3);

    const calls: string[] = [];
    const base = fixtureFetch();
    const second = await downloadHistory({
      ...options,
      authToken: "refreshed-fixture-token",
      fetch: async (r) => {
        calls.push(new URL(r.url).pathname);
        return base(r);
      },
      storage: createPersistentStorage(reopened, summary!.files, "refreshed-fixture-token"),
      resumeFrom: summary!.manifest,
    });
    expect(second.complete).toBe(true);
    expect(calls.filter((p) => !p.startsWith("/api/user/my/event"))).toEqual([
      "/api/user/event/1003/history",
    ]);

    const finished = summarizeSavedRun(await reopened.loadAll());
    expect(finished!.complete).toBe(true);
    expect(finished!.eventsComplete).toBe(4);
  });

  it("refuses to persist a response that echoes the session token", async () => {
    const store = (await createIndexedDBStore(new IDBFactory())).forAccount(ACCOUNT);
    const storage = createPersistentStorage(store, new Map(), "secret-token-value");
    await expect(storage.writeText("x.json", "echo secret-token-value here")).rejects.toBeInstanceOf(
      ExportBlockedError,
    );
    expect((await store.loadAll()).size).toBe(0);
  });

  it("ignores unusable saved data", () => {
    expect(summarizeSavedRun(new Map())).toBeNull();
    expect(summarizeSavedRun(new Map([["manifest.json", "not json"]]))).toBeNull();
    expect(
      summarizeSavedRun(new Map([["manifest.json", JSON.stringify({ schemaVersion: 1 })]])),
    ).toBeNull();
  });

  it("re-exports a saved run without a token", async () => {
    const storage = createPersistentStorage(null, new Map());
    await downloadHistory({ ...options, fetch: fixtureFetch(), storage });
    const zip = buildHistoryZip(
      storage.files,
      null,
      ACCOUNT,
      Date.parse("2026-05-01T00:00:00.000Z"),
    );
    expect(zip.length).toBeGreaterThan(100);
  });
});

describe("resuming when new events have appeared", () => {
  /** Serves the fixture account, optionally hiding events from the list. */
  function accountFetch(hidden: string[]): FetchLike {
    const base = fixtureFetch();
    return async (request) => {
      const response = await base(request);
      if (new URL(request.url).pathname !== "/api/user/my/event") return response;
      const body = JSON.parse(await response.text());
      body.success.events = body.success.events.filter(
        (e: { id: number }) => !hidden.includes(String(e.id)),
      );
      body.success.total = body.success.events.length;
      return json(JSON.stringify(body));
    };
  }

  it("downloads the new event and leaves finished ones alone", async () => {
    const store = (await createIndexedDBStore(new IDBFactory())).forAccount(ACCOUNT);
    const first = createPersistentStorage(store, new Map(), options.authToken);
    const before = await downloadHistory({ ...options, fetch: accountFetch(["1004"]), storage: first });
    expect(before.complete).toBe(true);
    expect(before.manifest.events.map((e) => e.eventID)).toEqual(["1001", "1002", "1003"]);

    const summary = summarizeSavedRun(await store.loadAll())!;
    expect(summary.complete).toBe(true); // finished, but 1004 appears later

    const calls: string[] = [];
    const base = accountFetch([]);
    const after = await downloadHistory({
      ...options,
      fetch: async (r) => {
        calls.push(new URL(r.url).pathname);
        return base(r);
      },
      storage: createPersistentStorage(store, summary.files, options.authToken),
      resumeFrom: summary.manifest,
    });

    expect(after.complete).toBe(true);
    expect(after.manifest.events.map((e) => e.eventID)).toEqual(["1001", "1002", "1003", "1004"]);
    expect(after.manifest.counts.events).toBe(4);
    expect(calls.filter((p) => !p.startsWith("/api/user/my/event")).sort()).toEqual([
      "/api/user/event/1004/history",
      "/api/user/event/1004/standing",
      "/api/user/event/1004/standing",
      "/api/user/event/deck/1004",
    ]);
    expect(calls).toContain("/api/user/my/event/1004");
  });
});
