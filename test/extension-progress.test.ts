import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  estimateRemainingMs,
  etaText,
  eventDate,
  eventDetailLine,
  eventStatusLine,
  formatDuration,
  listStatus,
  progressTitle,
  stepLabel,
} from "../src/extension/progress";
import { createTranslator } from "../src/extension/i18n";

// The catalogs live in JSON; tests read them directly, like the pages do.
const t = createTranslator(
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../src/extension/i18n/locales/en.json"),
      "utf8",
    ),
  ),
);

describe("progress formatting", () => {
  it("labels steps", () => {
    expect(stepLabel("detail", t)).toBe("event details");
    expect(stepLabel("history", t)).toBe("match history");
    expect(stepLabel("standing", t)).toBe("standings");
    expect(stepLabel("deck", t)).toBe("decklist");
  });

  it("keeps the date part of a start timestamp", () => {
    expect(eventDate("2026-08-22T10:00:00")).toBe("2026-08-22");
    expect(eventDate("2026-08-22T10:00:00Z")).toBe("2026-08-22");
    expect(eventDate(undefined)).toBeNull();
    expect(eventDate("not a date")).toBeNull();
  });

  it("builds the event status line", () => {
    expect(
      eventStatusLine({
        phase: "events",
        index: 37,
        total: 212,
        eventID: "1001",
        startAt: "2026-08-22T10:00:00",
        step: "history",
      }, t),
    ).toBe("Event 37 of 212 · match history");
    expect(
      eventStatusLine({
        phase: "events",
        index: 3,
        total: 10,
        eventID: "1003",
        step: "deck",
      }, t),
    ).toBe("Event 3 of 10 · decklist");
  });

  it("shows store, event name and date for the event being processed", () => {
    const base = { phase: "events", index: 1, total: 2, eventID: "1", step: "detail" } as const;
    expect(
      eventDetailLine({
        ...base,
        organizerName: "Fixture Store",
        eventName: "January Shop Battle",
        startAt: "2026-01-10T10:00:00",
      }),
    ).toBe("2026-01-10 · January Shop Battle · Fixture Store");
    expect(eventDetailLine({ ...base, startAt: "2026-01-10T10:00:00" })).toBe("2026-01-10");
    expect(eventDetailLine(base)).toBe("");
  });

  it("builds the list status line", () => {
    expect(listStatus(2, 5, t)).toBe("Fetching event list — page 2 of 5");
    expect(listStatus(1, undefined, t)).toBe("Fetching event list — page 1");
  });

  it("formats the document title", () => {
    expect(progressTitle(37, 212)).toBe("37/212");
  });

  it("formats durations in other locales", () => {
    expect(formatDuration(90_000, "ja")).toMatch(/1.*30/);
    expect(formatDuration(90_000, "zh-TW")).toMatch(/1.*30/);
  });

  it("formats durations", () => {
    expect(formatDuration(500)).toBe("<1s");
    expect(formatDuration(45_000)).toBe("45s");
    expect(formatDuration(90_000)).toBe("1m 30s");
    expect(formatDuration(60_000)).toBe("1m 00s");
    expect(formatDuration(7_500_000)).toBe("2h 05m");
  });

  it("estimates remaining time from the completed portion", () => {
    expect(estimateRemainingMs(1_000, 1, 10)).toBe(9_000);
    expect(estimateRemainingMs(30_000, 30, 60)).toBe(30_000);
    expect(estimateRemainingMs(0, 0, 10)).toBeNull();
    expect(estimateRemainingMs(1_000, 0, 10)).toBeNull();
    expect(estimateRemainingMs(1_000, 5, 0)).toBeNull();
    expect(etaText(1_000, 1, 10, t)).toBe("About 9s left");
    expect(etaText(0, 0, 10, t)).toBeNull();
  });
});
