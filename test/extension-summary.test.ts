import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { downloadHistory } from "../src/core/download";
import type { FetchLike } from "../src/core/types";
import { formatRecord, summarizeHistory } from "../src/extension/summary";

const fixtures = join(import.meta.dirname, "fixtures");
const fixture = (p: string) => readFileSync(join(fixtures, p), "utf8");
const json = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });

const fixtureFetch: FetchLike = async (request) => {
  const url = new URL(request.url);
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
  return json("{}", 404);
};

async function downloadFixtures(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  await downloadHistory({
    authToken: "tok",
    generation: "g",
    fetch: fixtureFetch,
    storage: { writeText: async (p, c) => void files.set(p, c) },
    config: { requestIntervalMs: 0, fetchDecks: false, gameTitleIDs: [15, 16] },
  });
  return files;
}

describe("summary parity with the Go report", () => {
  // test/fixtures/go-report-overall.json is the `overall` and `metadata` of
  // `bandai-history report --input test/fixtures` (side-6). Regenerate it with
  // that command whenever the report's counting rules or the fixtures change.
  const go = JSON.parse(fixture("go-report-overall.json"));

  it("reports the same counts and rates as the Go report", async () => {
    const summary = summarizeHistory(await downloadFixtures())!;
    expect(summary.eventsDownloaded).toBe(go.eventCount);
    expect(summary.eventsWithMatches).toBe(go.finishes.events);
    expect(summary.excludedRounds).toBe(go.excludedRounds);

    const m = go.matches;
    expect(summary.matches).toEqual({
      wins: m.matchWins,
      losses: m.matchLosses,
      draws: m.matchDraws,
      total: m.matches,
      winRate: m.matchWinRate,
    });
    expect(summary.games).toEqual({
      wins: m.gameWins,
      losses: m.gameLosses,
      draws: m.gameDraws,
      total: m.games,
      winRate: m.gameWinRate,
    });
    expect(summary.finishes.firstPlace).toBe(go.finishes.topOneCount);
    expect(summary.finishes.topQuarter).toBe(go.finishes.topQuarterCount);
    expect(summary.finishes.topQuarterOf).toBe(go.finishes.percentileEvents);
    expect(summary.finishes.bestRank).toBe(go.finishes.bestRank);
  });
});

describe("summarizeHistory", () => {
  it("returns null without a readable manifest", () => {
    expect(summarizeHistory(new Map())).toBeNull();
    expect(summarizeHistory(new Map([["manifest.json", "nope"]]))).toBeNull();
  });

  it("reads only artifacts the manifest marks complete", async () => {
    const files = await downloadFixtures();
    const manifest = JSON.parse(files.get("manifest.json")!);
    for (const event of manifest.events) event.historyComplete = false;
    files.set("manifest.json", JSON.stringify(manifest));
    const summary = summarizeHistory(files)!;
    expect(summary.eventsDownloaded).toBe(4);
    expect(summary.eventsWithMatches).toBe(0);
    expect(summary.matches.winRate).toBeNull();
  });

  it("reports the date range of events with results", async () => {
    const summary = summarizeHistory(await downloadFixtures())!;
    expect(summary.firstEventDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(summary.lastEventDate! >= summary.firstEventDate!).toBe(true);
  });

  it("formats records like the Go report", () => {
    expect(formatRecord({ wins: 5, losses: 1, draws: 0 })).toBe("5-1");
    expect(formatRecord({ wins: 2, losses: 2, draws: 1 })).toBe("2-2-1");
  });
});

import { createTranslator, LOCALES } from "../src/extension/i18n";
import { summaryLines } from "../src/extension/summaryView";

// The catalogs live in JSON; tests read them directly, like the pages do.
const catalogDir = join(import.meta.dirname, "../src/extension/i18n/locales");
const catalogFor = (locale: string) =>
  JSON.parse(readFileSync(join(catalogDir, `${locale}.json`), "utf8"));
const EN = catalogFor("en");

describe("summaryLines", () => {
  it("renders every line in every locale without leftover placeholders", async () => {
    const summary = summarizeHistory(await downloadFixtures())!;
    for (const locale of LOCALES) {
      const lines = summaryLines(summary, createTranslator(catalogFor(locale), EN), locale);
      expect(lines.length).toBeGreaterThanOrEqual(5);
      for (const line of lines) expect(line, locale).not.toMatch(/\{\w+\}/);
    }
  });

  it("states the headline figures in English", async () => {
    const summary = summarizeHistory(await downloadFixtures())!;
    const lines = summaryLines(summary, createTranslator(EN));
    expect(lines[0]).toBe("Events attended: 4 (2 with match results)");
    expect(lines.some((l) => l.startsWith("Match record: 5-1-1 — 71.4% win rate (7 matches)"))).toBe(true);
    expect(lines.some((l) => l === "1st place finishes: 1")).toBe(true);
  });

  it("says so when there is nothing to summarize", () => {
    const empty = summarizeHistory(new Map([["manifest.json", JSON.stringify({ events: [] })]]))!;
    expect(summaryLines(empty, createTranslator(EN))).toEqual([
      "Events attended: 0 (0 with match results)",
      "No completed matches to summarize yet.",
    ]);
  });
});

describe("summaryLines game record", () => {
  it("is left out when it equals the match record", () => {
    const record = { wins: 238, losses: 142, draws: 0, total: 380, winRate: 62.63 };
    const lines = summaryLines(
      {
        eventsDownloaded: 141,
        eventsWithMatches: 109,
        firstEventDate: null,
        lastEventDate: null,
        matches: record,
        games: { ...record },
        finishes: { firstPlace: 17, topQuarter: 42, topQuarterOf: 109, bestRank: 1 },
        bestFinish: { rank: 1, participants: 24 },
        excludedRounds: 0,
      },
      createTranslator(EN),
    );
    expect(lines.some((l) => l.startsWith("Game record"))).toBe(false);
    expect(lines.some((l) => l.startsWith("Match record: 238-142"))).toBe(true);
    expect(lines).toContain("Best finish: 1 of 24 players");
  });
});

describe("best finish", () => {
  it("carries the field size of the best result and falls back without one", async () => {
    const files = await downloadFixtures();
    const summary = summarizeHistory(files)!;
    expect(summary.bestFinish?.rank).toBe(summary.finishes.bestRank);

    const none = { ...summary, bestFinish: { rank: 3, participants: null } };
    expect(summaryLines(none, createTranslator(EN))).toContain("Best finish: 3");
  });
});
