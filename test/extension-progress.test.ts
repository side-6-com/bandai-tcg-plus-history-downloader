import { describe, expect, it } from "vitest";

import {
  estimateRemainingMs,
  etaText,
  eventDate,
  eventStatusLine,
  formatDuration,
  listStatus,
  progressTitle,
  stepLabel,
} from "../src/extension/progress";

describe("progress formatting", () => {
  it("labels steps", () => {
    expect(stepLabel("detail")).toBe("event details");
    expect(stepLabel("history")).toBe("match history");
    expect(stepLabel("deck")).toBe("decklist");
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
      }),
    ).toBe("Event 37 of 212 — 2026-08-22 · match history");
    expect(
      eventStatusLine({
        phase: "events",
        index: 3,
        total: 10,
        eventID: "1003",
        step: "deck",
      }),
    ).toBe("Event 3 of 10 · decklist");
  });

  it("builds the list status line", () => {
    expect(listStatus(2, 5)).toBe("Fetching event list — page 2 of 5");
    expect(listStatus(1)).toBe("Fetching event list — page 1");
  });

  it("formats the document title", () => {
    expect(progressTitle(37, 212)).toBe("37/212");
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
    expect(etaText(1_000, 1, 10)).toBe("~9s left");
    expect(etaText(0, 0, 10)).toBeNull();
  });
});
