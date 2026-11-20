import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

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
      return json(fixture(`raw/my-events/game-${url.searchParams.get("game_title_id")}/page-0.json`));
    }
    let m = url.pathname.match(/^\/api\/user\/my\/event\/(\d+)$/);
    if (m) return json(fixture(`raw/my-event-details/${m[1]}.json`));
    m = url.pathname.match(/^\/api\/user\/event\/(\d+)\/history$/);
    if (m) return json(fixture(`raw/event-history/${m[1]}.json`));
    m = url.pathname.match(/^\/api\/user\/event\/deck\/(\d+)$/);
    if (m) return m[1] === "1001" ? json(fixture("raw/event-decks/1001.json")) : json("{}", 404);
    throw new Error(`unmocked ${url.pathname}`);
  };
}

const options = {
  authToken: "fixture-token-value",
  generation: "run",
  now: () => 1_800_000_000_000,
  config: { requestIntervalMs: 0, maxAttempts: 1 },
};

describe("saved run in IndexedDB", () => {
  it("round-trips files and clears them", async () => {
    const store = await createIndexedDBStore(new IDBFactory());
    await store.put("a/b.json", "one");
    await store.put("manifest.json", "two");
    expect([...(await store.loadAll())].sort()).toEqual([
      ["a/b.json", "one"],
      ["manifest.json", "two"],
    ]);
    await store.clear();
    expect((await store.loadAll()).size).toBe(0);
  });

  it("purges saved data after the retention period and keeps it before", async () => {
    const store = await createIndexedDBStore(new IDBFactory());
    const day = 24 * 60 * 60 * 1000;
    await store.put("manifest.json", "x");
    const written = Date.now();
    expect(await store.purgeExpired(30 * day, written + 29 * day)).toBe(false);
    expect((await store.loadAll()).size).toBe(1);
    expect(await store.purgeExpired(30 * day, written + 31 * day)).toBe(true);
    expect((await store.loadAll()).size).toBe(0);
  });

  it("never lists the retention stamp as a file, and a new write renews it", async () => {
    const store = await createIndexedDBStore(new IDBFactory());
    await store.put("a.json", "one");
    expect([...(await store.loadAll()).keys()]).toEqual(["a.json"]);
    const day = 24 * 60 * 60 * 1000;
    await store.put("b.json", "two");
    expect(await store.purgeExpired(30 * day, Date.now() + 29 * day)).toBe(false);
  });

  it("stamps unstamped data instead of deleting it, and ignores an empty store", async () => {
    const factory = new IDBFactory();
    const raw = await new Promise<IDBDatabase>((resolve) => {
      const open = factory.open("bandai-tcg-history", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("files");
      open.onsuccess = () => resolve(open.result);
    });
    const tx = raw.transaction("files", "readwrite");
    tx.objectStore("files").put("legacy", "manifest.json");
    await new Promise((r) => (tx.oncomplete = r));
    raw.close();
    const store = await createIndexedDBStore(factory);
    const day = 24 * 60 * 60 * 1000;
    expect(await store.purgeExpired(30 * day, Date.now() + 100 * day)).toBe(false);
    expect((await store.loadAll()).size).toBe(1);
    expect(await (await createIndexedDBStore(new IDBFactory())).purgeExpired(1)).toBe(false);
  });

  it("lets an interrupted download resume from what the browser kept", async () => {
    const factory = new IDBFactory();
    const store = await createIndexedDBStore(factory);

    const first = createPersistentStorage(store, new Map(), options.authToken);
    const interrupted = await downloadHistory({
      ...options,
      fetch: fixtureFetch(["/api/user/event/1003/history"]),
      storage: first,
    });
    expect(interrupted.complete).toBe(false);

    // A new page load: a fresh store handle on the same database.
    const reopened = await createIndexedDBStore(factory);
    const summary = summarizeSavedRun(await reopened.loadAll());
    expect(summary).not.toBeNull();
    expect(summary!.complete).toBe(false);
    expect(summary!.events).toBe(4);
    expect(summary!.eventsComplete).toBe(3);

    const calls: string[] = [];
    const base = fixtureFetch();
    const second = await downloadHistory({
      ...options,
      fetch: async (r) => {
        calls.push(new URL(r.url).pathname);
        return base(r);
      },
      storage: createPersistentStorage(reopened, summary!.files, options.authToken),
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
    const store = await createIndexedDBStore(new IDBFactory());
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
    const zip = buildHistoryZip(storage.files, null);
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
    const store = await createIndexedDBStore(new IDBFactory());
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
      "/api/user/event/deck/1004",
    ]);
    expect(calls).toContain("/api/user/my/event/1004");
  });
});
