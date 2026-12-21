import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { downloadHistory } from "../src/core/download";
import { DownloadCancelledError } from "../src/core/client";
import { ERROR_LOG_FILE_NAME } from "../src/core/types";
import type { DownloadProgress, FetchLike, HistoryStorage } from "../src/core/types";

const fixtures = join(import.meta.dirname, "fixtures");

class MemoryStorage implements HistoryStorage {
  readonly files = new Map<string, string>();
  readonly writes: Array<{ path: string; contents: string }> = [];

  async writeText(path: string, contents: string): Promise<void> {
    this.writes.push({ path, contents });
    this.files.set(path, contents);
  }
}

function fixture(path: string): string {
  return readFileSync(join(fixtures, path), "utf8");
}

function jsonResponse(body: string, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function fixtureFetch(calls: Request[] = []): FetchLike {
  return async (request) => {
    calls.push(request.clone());
    const url = new URL(request.url);
    if (url.pathname === "/api/user/my/event") {
      const game = url.searchParams.get("game_title_id");
      const page = url.searchParams.get("offset") === "0" ? "page-0" : null;
      if (page && game === null) {
        // Unfiltered list: the two games' fixtures as one response.
        const events = ["15", "16"].flatMap(
          (id) => JSON.parse(fixture(`raw/my-events/game-${id}/page-0.json`)).success.events,
        );
        return jsonResponse(
          JSON.stringify({ success: { code: 200, events, total: events.length } }),
        );
      }
      const path = `raw/my-events/game-${game}/${page}.json`;
      if (page && existsSync(join(fixtures, path))) return jsonResponse(fixture(path));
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
      // Only 1001 registered a deck; 1002 answers 200 without registered_deck; the rest 404.
      if (deck[1] === "1001") return jsonResponse(fixture("raw/event-decks/1001.json"));
      if (deck[1] === "1002") return jsonResponse(fixture("raw/event-decks/none.json"));
      if (deck[1] === "1004") return jsonResponse(fixture("raw/event-decks/claimed-registered.json"));
      return jsonResponse(JSON.stringify({ error: { code: 404 } }), 404);
    }
    const standing = url.pathname.match(/^\/api\/user\/event\/(\d+)\/standing$/);
    if (standing) {
      const bracket = url.searchParams.get("is_bracket_single") === "true";
      // 1001 has both views, 1002 only Swiss, 1003 only a bracket, 1004 neither.
      const hasView =
        standing[1] === "1001" ||
        (standing[1] === "1002" && !bracket) ||
        (standing[1] === "1003" && bracket);
      if (hasView) {
        // 1002 is a Swiss-only event: its Swiss view says so, so the
        // extension must not ask for the bracket view.
        if (standing[1] === "1002" && !bracket) {
          return jsonResponse(fixture("raw/event-standings/swiss-only.json"));
        }
        return jsonResponse(fixture(`raw/event-standings/${bracket ? "bracket" : "swiss"}.json`));
      }
      return jsonResponse(
        JSON.stringify({
          error: {
            code: 400,
            message: "no standings",
            validations: { match_not_found: "ECEventStanding001" },
          },
        }),
        400,
      );
    }
    throw new Error(`unmocked Bandai request: ${request.method} ${url.pathname}`);
  };
}

const baseOptions = {
  authToken: "fixture-token-value",
  generation: "fixture-run",
  config: { requestIntervalMs: 0, timeoutMs: 1_000 },
};

describe("downloadHistory", () => {
  it("downloads every game by default with one unfiltered list, and preserves raw responses", async () => {
    const calls: Request[] = [];
    const storage = new MemoryStorage();
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage,
    });

    expect(result.complete).toBe(true);
    expect(result.fatalError).toBeUndefined();
    expect(result.manifest.schemaVersion).toBe(2);
    expect(result.manifest.generation).toBe("fixture-run");
    expect(result.manifest.config.gameTitleIDs).toEqual([]);
    expect(result.manifest.listPages).toHaveLength(1);
    expect(result.manifest.listPages[0]).toMatchObject({
      gameTitleID: "",
      raw: "generations/fixture-run/raw/my-events/all/page-0.json",
    });
    expect(result.manifest.counts).toMatchObject({
      events: 4,
      detailsComplete: 4,
      historiesComplete: 4,
      failures: 0,
    });
    expect(result.manifest.events.map((event) => event.eventID)).toEqual([
      "1001",
      "1002",
      "1003",
      "1004",
    ]);
    // The unfiltered list still tells which game each event belongs to.
    expect(result.manifest.events[0].listGameTitleIDs).toEqual(["15"]);
    expect(result.manifest.events[1].listGameTitleIDs).toEqual(["16"]);

    // The default list request omits game_title_id and carries the required
    // past-event and selected-tab flags.
    const listRequests = calls.filter(
      (call) => new URL(call.url).pathname === "/api/user/my/event",
    );
    expect(listRequests).toHaveLength(1);
    const listURL = new URL(listRequests[0].url);
    expect(listURL.searchParams.has("game_title_id")).toBe(false);
    expect(listURL.searchParams.get("selected_tab")).toBe("3");
    expect(listURL.searchParams.get("past_event_display_flg")).toBe("1");
    expect(listURL.searchParams.get("limit")).toBe("100");

    // The credential is passed verbatim and never serialized.
    expect(listRequests[0].headers.get("X-Authentication")).toBe("fixture-token-value");
    const manifest = storage.files.get("manifest.json")!;
    expect(manifest).not.toContain("fixture-token-value");
    expect(storage.files.get("generations/fixture-run/raw/my-event-details/1001.json")).toBe(
      fixture("raw/my-event-details/1001.json"),
    );
    expect(storage.files.get("generations/fixture-run/raw/event-history/1001.json")).toBe(
      fixture("raw/event-history/1001.json"),
    );

    // The first write is an incomplete manifest, before any raw artifact.
    expect(storage.writes[0].path).toBe("manifest.json");
    const firstManifest = JSON.parse(storage.writes[0].contents);
    expect(firstManifest.complete).toBe(false);
    expect(firstManifest.events).toEqual([]);
    expect(storage.writes[1].path).not.toBe("manifest.json");
  });

  it("refuses a response that echoes the session token", async () => {
    const inner = fixtureFetch();
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (/^\/api\/user\/my\/event\/\d+$/.test(url.pathname)) {
        return jsonResponse(
          JSON.stringify({
            success: { event: {}, echoed: "fixture-token-value" },
          }),
        );
      }
      return inner(request);
    };
    const storage = new MemoryStorage();
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: {
        requestIntervalMs: 0,
        fetchDecks: false,
        gameTitleIDs: [15, 16],
      },
    });

    expect(result.complete).toBe(false);
    expect(result.fatalError?.message).toMatch(/echoed the session token/);
    expect(
      [...storage.files.values()].some((contents) =>
        contents.includes("fixture-token-value"),
      ),
    ).toBe(false);
  });

  it("is rerunnable with a fresh generation and no duplicate events", async () => {
    const storage = new MemoryStorage();
    const first = await downloadHistory({
      ...baseOptions,
      generation: "run-1",
      fetch: fixtureFetch(),
      storage,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    const second = await downloadHistory({
      ...baseOptions,
      generation: "run-2",
      fetch: fixtureFetch(),
      storage,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });

    expect(first.manifest.counts.events).toBe(4);
    expect(second.manifest.counts.events).toBe(4);
    expect(second.manifest.events.map((event) => event.eventID)).toEqual([
      "1001",
      "1002",
      "1003",
      "1004",
    ]);
    expect(new Set(second.manifest.events.map((event) => event.eventID)).size).toBe(4);
    expect(first.manifest.generation).toBe("run-1");
    expect(second.manifest.generation).toBe("run-2");
    expect(first.manifest.events[0].detailRaw).toContain("generations/run-1/");
    expect(second.manifest.events[0].detailRaw).toContain("generations/run-2/");
    expect(first.manifest.events[0].detailRaw).not.toBe(second.manifest.events[0].detailRaw);
    // Both generations remain on disk, but the published manifest points only
    // at the newest one.
    expect(storage.files.has("generations/run-1/raw/event-history/1001.json")).toBe(true);
    expect(storage.files.has("generations/run-2/raw/event-history/1001.json")).toBe(true);
    expect(storage.files.size).toBe(33);
  });

  it("honours repeatable game ids and tab/past overrides", async () => {
    const calls: Request[] = [];
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage: new MemoryStorage(),
      config: {
        requestIntervalMs: 0,
        gameTitleIDs: [16],
        selectedTab: 5,
        pastEventDisplayFlag: "0",
      },
    });

    expect(result.complete).toBe(true);
    expect(result.manifest.config.gameTitleIDs).toEqual(["16"]);
    expect(result.manifest.events.map((event) => event.eventID)).toEqual(["1002", "1004"]);
    const listURL = new URL(
      calls.find((call) => new URL(call.url).pathname === "/api/user/my/event")!.url,
    );
    expect(listURL.searchParams.get("game_title_id")).toBe("16");
    expect(listURL.searchParams.get("selected_tab")).toBe("5");
    expect(listURL.searchParams.get("past_event_display_flg")).toBe("0");
  });

  it("paginates until total and does not duplicate overlapping ids", async () => {
    const calls: Request[] = [];
    const storage = new MemoryStorage();
    const fetchImpl: FetchLike = async (request) => {
      calls.push(request.clone());
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        const offset = url.searchParams.get("offset");
        const events = offset === "0"
          ? [
              { id: 1001, game_title_id: "15" },
              { id: 1002, game_title_id: "15" },
            ]
          : [
              { id: 1001, game_title_id: "15" },
              { id: 1003, game_title_id: "15" },
            ];
        return jsonResponse(JSON.stringify({ success: { events, total: 3 } }));
      }
      const detail = url.pathname.match(/^\/api\/user\/my\/event\/(\d+)$/);
      if (detail) {
        return jsonResponse(JSON.stringify({ success: { event: { id: Number(detail[1]) } } }));
      }
      return jsonResponse(JSON.stringify({ success: { event: {}, rounds: [] } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, gameTitleIDs: [15], pageLimit: 2 },
    });

    expect(result.complete).toBe(true);
    expect(result.manifest.events.map((event) => event.eventID)).toEqual([
      "1001",
      "1002",
      "1003",
    ]);
    expect(result.manifest.listPages).toHaveLength(2);
    expect(
      storage.files.has("generations/fixture-run/raw/my-events/game-15/page-1.json"),
    ).toBe(true);
    expect(calls.filter((call) => new URL(call.url).pathname === "/api/user/my/event")).toHaveLength(2);
  });

  it("records a stalled pagination run instead of looping", async () => {
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        const events = url.searchParams.get("offset") === "0"
          ? [{ id: 1001 }, { id: 1002 }]
          : [];
        return jsonResponse(JSON.stringify({ success: { events, total: 5 } }));
      }
      return jsonResponse(JSON.stringify({ success: {} }));
    };

    const storage = new MemoryStorage();
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, gameTitleIDs: [15], pageLimit: 2 },
    });

    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeUndefined();
    expect(result.manifest.failures[0].message).toContain("empty page");
    expect(storage.files.get(ERROR_LOG_FILE_NAME)).toContain("\"endpoint\":\"/api/user/my/event\"");
  });

  it("records when a non-empty page stops advancing", async () => {
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(
          JSON.stringify({ success: { events: [{ id: 1001 }, { id: 1002 }], total: 5 } }),
        );
      }
      return jsonResponse(JSON.stringify({ success: {} }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, gameTitleIDs: [15], pageLimit: 2 },
    });

    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeUndefined();
    expect(result.manifest.failures[0].message).toContain("stopped advancing");
  });

  it("retries transient errors and bounds Retry-After", async () => {
    let listAttempts = 0;
    const sleeps: number[] = [];
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        listAttempts++;
        if (listAttempts === 1) return jsonResponse("{}", 500);
        if (listAttempts === 2) {
          return jsonResponse("{}", 429, { "Retry-After": "10" });
        }
        return jsonResponse(JSON.stringify({ success: { events: [], total: 0 } }));
      }
      throw new Error("unexpected request");
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      config: {
        requestIntervalMs: 0,
        maxAttempts: 3,
        maxRetryAfterMs: 1_500,
        gameTitleIDs: [15],
      },
    });

    expect(result.complete).toBe(true);
    expect(listAttempts).toBe(3);
    expect(sleeps).toContain(1_500);
  });

  it("backs off exponentially between retries, capped", async () => {
    let listAttempts = 0;
    let clock = 0;
    const sleeps: number[] = [];
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        listAttempts++;
        return jsonResponse("{}", 500);
      }
      throw new Error("unexpected request");
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      config: {
        requestIntervalMs: 1_000,
        maxAttempts: 4,
        maxRetryAfterMs: 3_000,
        gameTitleIDs: [15],
      },
    });

    expect(result.complete).toBe(false);
    expect(listAttempts).toBe(4);
    // Retry waits double (1s, 2s) and stop at the cap (3s), never 4s. Rate-limit
    // waits stay below 1s here, so the filter keeps only the backoff waits.
    expect(sleeps.filter((ms) => ms >= 1_000)).toEqual([1_000, 2_000, 3_000]);
  });

  it("logs an auth rejection and keeps the rest of the run", async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      calls.push(url.pathname);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(JSON.stringify({ success: { events: [{ id: 1001 }], total: 1 } }));
      }
      if (url.pathname === "/api/user/my/event/1001") {
        return jsonResponse(JSON.stringify({ error: "unauthorized" }), 401);
      }
      return jsonResponse(JSON.stringify({ success: { event: {}, rounds: [] } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeUndefined();
    expect(calls).toContain("/api/user/event/1001/history");
    expect(result.manifest.failures[0].message).toContain("rejected with HTTP 401");
    expect(result.manifest.failures[0].status).toBe(401);
  });

  it("gives up after max attempts", async () => {
    let requests = 0;
    const fetchImpl: FetchLike = async () => {
      requests++;
      return jsonResponse("{}", 500);
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, maxAttempts: 3, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeUndefined();
    expect(requests).toBe(3);
  });

  it("writes the error log into the archive with the membership", async () => {
    const storage = new MemoryStorage();
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(JSON.stringify({ success: { events: [{ id: 1001 }], total: 1 } }));
      }
      if (url.pathname === "/api/user/my/event/1001") return jsonResponse("{}", 500);
      return jsonResponse(JSON.stringify({ success: { event: {}, rounds: [] } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      membershipNumber: "0000000001",
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, maxAttempts: 1, gameTitleIDs: [15] },
    });

    expect(result.fatalError).toBeUndefined();

    const entries = (storage.files.get(ERROR_LOG_FILE_NAME) ?? "")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      membership: "0000000001",
      event: "1001",
      endpoint: "/api/user/my/event/{eventID}",
      status: 500,
    });
    expect(entries[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("marks malformed JSON incomplete and preserves the raw list page", async () => {
    const storage = new MemoryStorage();
    const fetchImpl: FetchLike = async () =>
      new Response("{not json", { status: 200, headers: { "Content-Type": "application/json" } });

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.failures[0].message).toContain("malformed JSON");
    expect(
      storage.files.get("generations/fixture-run/raw/my-events/game-15/page-0.json"),
    ).toBe("{not json");
  });

  it("still fetches history when a detail fails, and reports the run incomplete", async () => {
    const storage = new MemoryStorage();
    const calls: Request[] = [];
    const fetchImpl: FetchLike = async (request) => {
      calls.push(request.clone());
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(JSON.stringify({ success: { events: [{ id: 1001 }], total: 1 } }));
      }
      if (url.pathname === "/api/user/my/event/1001") return jsonResponse("{}", 500);
      return jsonResponse(JSON.stringify({ success: { event: {}, rounds: [] } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, maxAttempts: 1, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.events[0]).toMatchObject({
      detailComplete: false,
      historyComplete: true,
    });
    expect(
      storage.files.has("generations/fixture-run/raw/event-history/1001.json"),
    ).toBe(true);
    expect(calls.some((call) => new URL(call.url).pathname === "/api/user/event/1001/history")).toBe(true);
  });

  it("replaces a previous complete manifest with an incomplete one when a new run fails before writing raw files", async () => {
    const storage = new MemoryStorage();
    const complete = await downloadHistory({
      ...baseOptions,
      generation: "complete-run",
      fetch: fixtureFetch(),
      storage,
    });
    expect(complete.complete).toBe(true);

    const failed = await downloadHistory({
      ...baseOptions,
      generation: "failed-run",
      fetch: async () => {
        throw new Error("network died");
      },
      storage,
      config: { requestIntervalMs: 0, maxAttempts: 1, gameTitleIDs: [15] },
    });

    expect(failed.complete).toBe(false);
    expect(failed.manifest.generation).toBe("failed-run");
    expect(failed.manifest.events).toEqual([]);
    expect(failed.manifest.failures.length).toBeGreaterThan(0);
    const published = JSON.parse(storage.files.get("manifest.json")!);
    expect(published.generation).toBe("failed-run");
    expect(published.complete).toBe(false);
    // The old complete generation is untouched, but the manifest no longer
    // points at it.
    expect(storage.files.has("generations/complete-run/raw/event-history/1001.json")).toBe(
      true,
    );
    expect(storage.writes[0].path).toBe("manifest.json");
    expect(JSON.parse(storage.writes[0].contents).complete).toBe(false);
  });

  it("marks a detail without success.event incomplete and still keeps the raw body", async () => {
    const storage = new MemoryStorage();
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(JSON.stringify({ success: { events: [{ id: 1001 }], total: 1 } }));
      }
      if (url.pathname === "/api/user/my/event/1001") {
        return jsonResponse(JSON.stringify({ success: { code: 200 } }));
      }
      return jsonResponse(JSON.stringify({ success: { event: {}, rounds: [] } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      config: { requestIntervalMs: 0, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.events[0]).toMatchObject({
      detailComplete: false,
      historyComplete: true,
    });
    expect(result.manifest.failures[0].message).toContain("success.event");
    expect(
      storage.files.has("generations/fixture-run/raw/my-event-details/1001.json"),
    ).toBe(true);
  });

  it("marks a history without success.rounds incomplete", async () => {
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === "/api/user/my/event") {
        return jsonResponse(JSON.stringify({ success: { events: [{ id: 1001 }], total: 1 } }));
      }
      if (url.pathname === "/api/user/my/event/1001") {
        return jsonResponse(JSON.stringify({ success: { event: { id: 1001 } } }));
      }
      return jsonResponse(JSON.stringify({ success: { event: { series_title: "x" } } }));
    };

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.events[0]).toMatchObject({
      detailComplete: true,
      historyComplete: false,
    });
    expect(result.manifest.failures[0].message).toContain("success.rounds");
  });

  it("gives each run a unique generation when none is supplied", async () => {
    const storage = new MemoryStorage();
    const first = await downloadHistory({
      ...baseOptions,
      generation: undefined,
      fetch: fixtureFetch(),
      storage,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    const second = await downloadHistory({
      ...baseOptions,
      generation: undefined,
      fetch: fixtureFetch(),
      storage,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });

    expect(first.manifest.generation).not.toBe(second.manifest.generation);
    expect(first.manifest.events[0].detailRaw).not.toBe(second.manifest.events[0].detailRaw);
    expect(storage.writes[0].path).toBe("manifest.json");
    expect(JSON.parse(storage.writes[0].contents).complete).toBe(false);
  });

  it("completes an empty account with zero events", async () => {
    const fetchImpl: FetchLike = async () =>
      jsonResponse(JSON.stringify({ success: { events: [], total: 0 } }));

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, gameTitleIDs: [15] },
    });

    expect(result.complete).toBe(true);
    expect(result.manifest.counts.events).toBe(0);
    expect(result.manifest.failures).toEqual([]);
  });
});

describe("generated contract", () => {
  it("keeps only the history and deck endpoints and their reachable schemas", () => {
    const spec = JSON.parse(fixture("../../src/core/generated/bandai-api.openapi.json"));
    expect(Object.keys(spec.paths)).toEqual([
      "/api/user/my/event",
      "/api/user/my/event/{eventID}",
      "/api/user/event/{eventID}/history",
      "/api/user/event/deck/{eventID}",
      "/api/user/event/{eventID}/standing",
    ]);
    expect(spec.components.schemas.UserEventDeckGetResponse).toBeDefined();
    expect(spec.components.schemas.UserEventHistoryGetResponse).toBeDefined();
    expect(spec.components.schemas.UserEventStandingGetResponse).toBeDefined();
    expect(spec.components.schemas.UserMyEventGetResponse).toBeDefined();
    expect(spec.components.schemas.UserMyEventListSuccessResponse).toBeDefined();
    expect(spec.components.schemas.UserEventListSuccessResponse).toBeUndefined();
  });
});

describe("userAgent and structured progress", () => {
  it("omits User-Agent unless one is supplied", async () => {
    const calls: Request[] = [];
    await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage: new MemoryStorage(),
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call.headers.has("User-Agent")).toBe(false);

    const withUA: Request[] = [];
    await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(withUA),
      storage: new MemoryStorage(),
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
      userAgent: "test-agent/1",
    });
    for (const call of withUA) expect(call.headers.get("User-Agent")).toBe("test-agent/1");
  });

  it("emits rising event indexes and a final done event", async () => {
    const events: DownloadProgress[] = [];
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(),
      storage: new MemoryStorage(),
      onProgressEvent: (progress) => events.push(progress),
    });

    expect(events.some((e) => e.phase === "lists")).toBe(true);
    const steps = events.filter((e) => e.phase === "events");
    // Store and event name come from the list response and ride along.
    const first = steps.find((e) => e.eventID === "1001");
    expect(first?.organizerName).toBe("Fixture Store");
    expect(first?.eventName).toBe("January Shop Battle");
    const indexes = steps.map((e) => e.index);
    expect(indexes[0]).toBe(1);
    expect(indexes.at(-1)).toBe(steps[0].total);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    expect(new Set(steps.map((e) => e.step))).toEqual(
      new Set(["detail", "history", "standing", "deck"]),
    );
    expect(events.at(-1)).toEqual({ phase: "done", complete: result.complete, failures: 0 });
  });
});

describe("registered decklists", () => {
  it("saves the deck of an event that has one and records none for the rest", async () => {
    const storage = new MemoryStorage();
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(),
      storage,
    });

    expect(result.complete).toBe(true);
    expect(result.manifest.counts.decksSaved).toBe(1);
    expect(result.manifest.config.fetchDecks).toBe(true);
    const byID = new Map(result.manifest.events.map((e) => [e.eventID, e]));
    expect(byID.get("1001")).toMatchObject({
      deck: "saved",
      deckRaw: "generations/fixture-run/raw/event-decks/1001.json",
    });
    expect(storage.files.has("generations/fixture-run/raw/event-decks/1002.json")).toBe(false);
    expect(byID.get("1001")?.deckFlags).toEqual({ accepting: true, registered: true });
    expect(byID.get("1002")?.deckFlags).toEqual({ accepting: false, registered: false });
    expect(byID.get("1003")?.deckFlags).toBeUndefined();
    for (const id of ["1002", "1003", "1004"]) {
      expect(byID.get(id)?.deck).toBe("none");
    }
    expect(byID.get("1002")?.deckRaw).toBeUndefined();
    expect(byID.get("1003")?.deckRaw).toBeUndefined();
    // 1004 claims a registration (is_deck_register) without registered_deck:
    // the body is kept so the disagreement can be investigated.
    expect(byID.get("1004")?.deckRaw).toBe("generations/fixture-run/raw/event-decks/1004.json");
    const saved = storage.files.get("generations/fixture-run/raw/event-decks/1001.json")!;
    expect(JSON.parse(saved).success.registered_deck.deck_name).toBe("Fixture Deck");
  });

  it("marks the run incomplete when a deck request fails with a server error", async () => {
    const inner = fixtureFetch();
    const fetchImpl: FetchLike = async (request) => {
      if (new URL(request.url).pathname === "/api/user/event/deck/1002") {
        return jsonResponse("{}", 500);
      }
      return inner(request);
    };
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, timeoutMs: 1_000, maxAttempts: 1 },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.failures).toEqual([
      expect.objectContaining({ scope: "deck", eventID: "1002" }),
    ]);
    expect(result.manifest.events.find((e) => e.eventID === "1002")?.deck).toBe("failed");
  });

  it("does not request decks when fetchDecks is false", async () => {
    const calls: Request[] = [];
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, fetchDecks: false },
    });

    expect(result.complete).toBe(true);
    expect(calls.some((c) => new URL(c.url).pathname.includes("/event/deck/"))).toBe(false);
    expect(result.manifest.events.every((e) => e.deck === undefined)).toBe(true);
    expect(result.manifest.counts.decksSaved).toBe(0);
  });
});

describe("standings", () => {
  it("fetches both views for every event and records saved or none", async () => {
    const calls: Request[] = [];
    const storage = new MemoryStorage();
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage,
    });

    expect(result.complete).toBe(true);
    expect(result.manifest.config.fetchStandings).toBe(true);

    // One request per view per event, with the flag explicit both ways.
    const standingCalls = calls
      .map((call) => new URL(call.url))
      .filter((url) => url.pathname.endsWith("/standing"));
    // Four events, two views each, minus 1002's bracket: its Swiss view says
    // only_swiss, so the bracket view is never requested.
    expect(standingCalls).toHaveLength(7);
    expect(
      standingCalls.some(
        (url) =>
          url.pathname === "/api/user/event/1002/standing" &&
          url.searchParams.get("is_bracket_single") === "true",
      ),
    ).toBe(false);
    expect(new Set(standingCalls.map((url) => url.searchParams.get("is_bracket_single")))).toEqual(
      new Set(["true", "false"]),
    );

    const byID = new Map(result.manifest.events.map((e) => [e.eventID, e]));
    const raw = (id: string, view: string) =>
      `generations/fixture-run/raw/event-standings/${id}-${view}.json`;
    expect(byID.get("1001")?.standings).toEqual({
      swiss: { status: "saved", raw: raw("1001", "swiss") },
      bracket: { status: "saved", raw: raw("1001", "bracket") },
    });
    expect(byID.get("1002")?.standings).toEqual({
      swiss: { status: "saved", raw: raw("1002", "swiss") },
      bracket: { status: "none" },
    });
    expect(byID.get("1003")?.standings).toEqual({
      swiss: { status: "none" },
      bracket: { status: "saved", raw: raw("1003", "bracket") },
    });
    expect(byID.get("1004")?.standings).toEqual({
      swiss: { status: "none" },
      bracket: { status: "none" },
    });
    expect(result.manifest.counts.standingsSaved).toBe(4);
    // A view with no standings saves nothing.
    expect(storage.files.has(raw("1002", "bracket"))).toBe(false);
    expect(storage.files.has(raw("1004", "swiss"))).toBe(false);
    const saved = storage.files.get(raw("1001", "swiss"))!;
    expect(JSON.parse(saved).success.event.round_no).toBe("3");
  });

  it("marks the run incomplete when a standing request fails", async () => {
    const inner = fixtureFetch();
    const fetchImpl: FetchLike = async (request) => {
      const url = new URL(request.url);
      if (
        url.pathname === "/api/user/event/1001/standing" &&
        url.searchParams.get("is_bracket_single") === "true"
      ) {
        return jsonResponse("{}", 500);
      }
      return inner(request);
    };
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, maxAttempts: 1 },
    });

    expect(result.complete).toBe(false);
    expect(result.manifest.failures).toEqual([
      expect.objectContaining({ scope: "standing", eventID: "1001" }),
    ]);
    const event = result.manifest.events.find((e) => e.eventID === "1001");
    expect(event?.standings?.swiss?.status).toBe("saved");
    expect(event?.standings?.bracket?.status).toBe("failed");
  });

  it("retries only the view that failed when resumed", async () => {
    const inner = fixtureFetch();
    const storage = new MemoryStorage();
    const first = await downloadHistory({
      ...baseOptions,
      fetch: async (request) => {
        const url = new URL(request.url);
        if (
          url.pathname === "/api/user/event/1001/standing" &&
          url.searchParams.get("is_bracket_single") === "true"
        ) {
          return jsonResponse("{}", 500);
        }
        return inner(request);
      },
      storage,
      config: { requestIntervalMs: 0, maxAttempts: 1 },
    });
    expect(first.complete).toBe(false);

    const calls: Request[] = [];
    const second = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage,
      resumeFrom: JSON.parse(storage.files.get("manifest.json")!),
    });

    expect(second.complete).toBe(true);
    const retried = calls
      .map((call) => new URL(call.url))
      .filter((url) => url.pathname.endsWith("/standing"));
    expect(retried).toHaveLength(1);
    expect(retried[0].pathname).toBe("/api/user/event/1001/standing");
    expect(retried[0].searchParams.get("is_bracket_single")).toBe("true");
  });

  it("does not request standings when fetchStandings is false", async () => {
    const calls: Request[] = [];
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage: new MemoryStorage(),
      config: { requestIntervalMs: 0, fetchStandings: false },
    });

    expect(result.complete).toBe(true);
    expect(calls.some((call) => new URL(call.url).pathname.endsWith("/standing"))).toBe(false);
    expect(result.manifest.events.every((event) => event.standings === undefined)).toBe(true);
    expect(result.manifest.counts.standingsSaved).toBe(0);
  });
});

describe("resuming a download", () => {
  const fixed = { now: () => 1_800_000_000_000 };

  it("requests only the missing steps and ends identical to an uninterrupted run", async () => {
    const inner = fixtureFetch();
    const flaky: FetchLike = async (request) => {
      const path = new URL(request.url).pathname;
      if (path === "/api/user/event/1003/history" || path === "/api/user/event/deck/1002") {
        return jsonResponse("{}", 500);
      }
      return inner(request);
    };
    const storage = new MemoryStorage();
    const first = await downloadHistory({
      ...baseOptions,
      ...fixed,
      fetch: flaky,
      storage,
      config: { requestIntervalMs: 0, maxAttempts: 1, gameTitleIDs: [15, 16] },
    });
    expect(first.complete).toBe(false);
    expect(first.manifest.failures.map((f) => f.scope).sort()).toEqual(["deck", "history"]);

    // Simulate persistence: the manifest is read back from storage.
    const saved = JSON.parse(storage.files.get("manifest.json")!);
    const calls: Request[] = [];
    const second = await downloadHistory({
      ...baseOptions,
      ...fixed,
      fetch: fixtureFetch(calls),
      storage,
      resumeFrom: saved,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });

    const paths = calls
      .map((c) => new URL(c.url).pathname)
      .filter((p) => !p.startsWith("/api/user/my/event"))
      .sort();
    expect(paths).toEqual(["/api/user/event/1003/history", "/api/user/event/deck/1002"]);
    // The list pages are fetched again so new events are noticed.
    expect(calls.some((c) => new URL(c.url).pathname === "/api/user/my/event")).toBe(true);

    expect(second.complete).toBe(true);
    expect(second.manifest.generation).toBe("fixture-run");
    expect(second.manifest.failures).toEqual([]);

    const fresh = new MemoryStorage();
    await downloadHistory({
      ...baseOptions,
      ...fixed,
      fetch: fixtureFetch(),
      storage: fresh,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    // The error log is run history, not archive data: the first, flaky run
    // wrote it and a later resume does not erase it. Everything else must be
    // identical to an uninterrupted run.
    const archivePaths = (files: MemoryStorage) =>
      [...files.files.keys()].filter((path) => path !== ERROR_LOG_FILE_NAME).sort();
    expect(archivePaths(storage)).toEqual(archivePaths(fresh));
    for (const [path, contents] of fresh.files) {
      if (path === "manifest.json") {
        // Same content; key order differs for fields set on a resumed event.
        expect(JSON.parse(storage.files.get(path)!)).toEqual(JSON.parse(contents));
      } else {
        expect(storage.files.get(path), path).toBe(contents);
      }
    }
    expect(storage.files.get(ERROR_LOG_FILE_NAME)).toBeDefined();
  });

  it("does not trust raw paths recorded in the saved manifest", async () => {
    const storage = new MemoryStorage();
    await downloadHistory({
      ...baseOptions,
      ...fixed,
      fetch: fixtureFetch(),
      storage,
      config: { requestIntervalMs: 0, fetchDecks: false, gameTitleIDs: [15, 16] },
    });
    const saved = JSON.parse(storage.files.get("manifest.json")!);
    saved.events[0].detailRaw = "../../escape.json";
    saved.events[0].detailComplete = false;
    const resumed = new MemoryStorage();
    await downloadHistory({
      ...baseOptions,
      ...fixed,
      fetch: fixtureFetch(),
      storage: resumed,
      resumeFrom: saved,
      config: { requestIntervalMs: 0, fetchDecks: false, gameTitleIDs: [15, 16] },
    });
    expect([...resumed.files.keys()].every((p) => !p.includes(".."))).toBe(true);
  });

  it("rejects a manifest of another schema version", async () => {
    await expect(
      downloadHistory({
        ...baseOptions,
        fetch: fixtureFetch(),
        storage: new MemoryStorage(),
        resumeFrom: { schemaVersion: 1 } as never,
      }),
    ).rejects.toThrow(/schema version/);
  });
});

describe("stopping a download", () => {
  it("makes no requests when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const calls: Request[] = [];
    const storage = new MemoryStorage();

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage,
      signal: controller.signal,
    });

    expect(calls).toEqual([]);
    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeInstanceOf(DownloadCancelledError);
    expect(result.manifest.complete).toBe(false);
    expect(result.manifest.failures).toEqual([]);
    const published = JSON.parse(storage.files.get("manifest.json")!);
    expect(published.complete).toBe(false);
  });

  it("stops at the next request and keeps a resumable partial manifest", async () => {
    const controller = new AbortController();
    const inner = fixtureFetch();
    const calls: Request[] = [];
    const fetchImpl: FetchLike = async (request) => {
      calls.push(request.clone());
      // Abort while the second request is in flight: the response arrives, but
      // the client must discard it and stop before the following step.
      if (calls.length === 2) controller.abort();
      return inner(request);
    };
    const storage = new MemoryStorage();

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fetchImpl,
      storage,
      signal: controller.signal,
    });

    expect(calls).toHaveLength(2);
    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeInstanceOf(DownloadCancelledError);
    expect(result.manifest.complete).toBe(false);
    expect(result.manifest.failures).toEqual([]);
    expect(result.manifest.counts.events).toBe(4);
    expect(result.manifest.counts.detailsComplete).toBe(0);

    const saved = JSON.parse(storage.files.get("manifest.json")!);
    const resumed = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(),
      storage,
      resumeFrom: saved,
    });
    expect(resumed.complete).toBe(true);
    expect(resumed.manifest.counts.detailsComplete).toBe(4);
    expect(resumed.manifest.counts.historiesComplete).toBe(4);
  });

  it("stops during the request-interval wait instead of sleeping through it", async () => {
    const controller = new AbortController();
    const calls: Request[] = [];

    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage: new MemoryStorage(),
      signal: controller.signal,
      sleep: async () => {
        controller.abort();
      },
      config: { requestIntervalMs: 500, timeoutMs: 1_000 },
    });

    // Only the list page was requested; the wait before the first event was cut
    // short by the abort rather than lasting the full interval.
    expect(calls).toHaveLength(1);
    expect(result.complete).toBe(false);
    expect(result.fatalError).toBeInstanceOf(DownloadCancelledError);
    expect(result.manifest.failures).toEqual([]);
  });
});

describe("event list pages whose events are already known", () => {
  const ids = [1001, 1002, 1003, 1004];
  /** Paged list: every game returns the same four events, two per page. */
  const pagedFetch: FetchLike = async (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/api/user/my/event") {
      const offset = Number(url.searchParams.get("offset"));
      const events = ids.slice(offset, offset + 2).map((id) => ({ id }));
      return jsonResponse(JSON.stringify({ success: { events, total: ids.length } }));
    }
    if (url.pathname.match(/^\/api\/user\/my\/event\/(\d+)$/)) {
      return jsonResponse(fixture("raw/my-event-details/1001.json"));
    }
    if (url.pathname.match(/^\/api\/user\/event\/\d+\/history$/)) {
      return jsonResponse(fixture("raw/event-history/1001.json"));
    }
    return jsonResponse("{}", 404);
  };
  const config = { requestIntervalMs: 0, pageLimit: 2, fetchDecks: false, gameTitleIDs: [15, 16] };

  it("does not mistake a page of known events for a stalled list (second game)", async () => {
    const result = await downloadHistory({
      ...baseOptions,
      fetch: pagedFetch,
      storage: new MemoryStorage(),
      config,
    });
    expect(result.fatalError).toBeUndefined();
    expect(result.manifest.counts.events).toBe(4);
    expect(result.manifest.events[0].listGameTitleIDs).toEqual(["15", "16"]);
  });

  it("resumes a multi-page list instead of reporting it stalled", async () => {
    const storage = new MemoryStorage();
    const first = await downloadHistory({ ...baseOptions, fetch: pagedFetch, storage, config });
    expect(first.complete).toBe(true);

    const second = await downloadHistory({
      ...baseOptions,
      fetch: pagedFetch,
      storage,
      config,
      resumeFrom: JSON.parse(storage.files.get("manifest.json")!),
    });
    expect(second.fatalError).toBeUndefined();
    expect(second.complete).toBe(true);
    expect(second.manifest.failures).toEqual([]);
  });
});

describe("resuming an event with only some steps saved", () => {
  async function resumeWith(edit: (event: Record<string, unknown>) => void): Promise<string[]> {
    const storage = new MemoryStorage();
    await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(),
      storage,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    const saved = JSON.parse(storage.files.get("manifest.json")!);
    edit(saved.events.find((e: { eventID: string }) => e.eventID === "1001"));
    const calls: Request[] = [];
    const result = await downloadHistory({
      ...baseOptions,
      fetch: fixtureFetch(calls),
      storage,
      resumeFrom: saved,
      config: { ...baseOptions.config, gameTitleIDs: [15, 16] },
    });
    expect(result.complete).toBe(true);
    return calls
      .map((c) => new URL(c.url).pathname)
      .filter((p) => !p.startsWith("/api/user/my/event") || /\/\d+$/.test(p))
      .filter((p) => p !== "/api/user/my/event")
      .sort();
  }

  it("fetches only the detail when the deck was saved but the detail was not", async () => {
    const paths = await resumeWith((event) => {
      event.detailComplete = false; // history complete, deck "saved"
    });
    expect(paths).toEqual(["/api/user/my/event/1001"]);
  });

  it("fetches only the deck when the detail and history were saved but the deck was not", async () => {
    const paths = await resumeWith((event) => {
      delete event.deck;
      delete event.deckRaw;
      delete event.deckFlags;
    });
    expect(paths).toEqual(["/api/user/event/deck/1001"]);
  });

  it("fetches the history and deck when only the detail was saved", async () => {
    const paths = await resumeWith((event) => {
      event.historyComplete = false;
      event.deck = "failed";
    });
    expect(paths).toEqual(["/api/user/event/1001/history", "/api/user/event/deck/1001"]);
  });
});
