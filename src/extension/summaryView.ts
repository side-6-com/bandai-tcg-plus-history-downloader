import type { Translate } from "./i18n";
import { formatRecord, type HistorySummary } from "./summary";

function rate(value: number | null, locale: string): string {
  if (value === null) return "–";
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/** `YYYY-MM-DD` as month and year ("Sep 2025"); anything else is shown as is. */
function monthYear(date: string, locale: string): string {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed)) return date;
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", timeZone: "UTC" }).format(
    parsed,
  );
}

/** One cell of the done screen's stats grid. `sub` is "" when there is none. */
export interface SummaryStat {
  label: string;
  value: string;
  sub: string;
  /** Long values (a date range) take two grid columns. */
  wide?: boolean;
}

export interface SummaryView {
  stats: SummaryStat[];
  /** Notes under the grid: nothing counted yet, rounds left out. */
  notes: string[];
}

/** The brief report as grid cells, in display order. Empty parts are omitted. */
export function summaryView(summary: HistorySummary, t: Translate, locale = "en"): SummaryView {
  const number = new Intl.NumberFormat(locale);
  const stats: SummaryStat[] = [
    {
      label: t("statEvents"),
      value: number.format(summary.eventsDownloaded),
      sub: t("statEventsSub", { count: number.format(summary.eventsWithMatches) }),
    },
  ];
  const notes: string[] = [];
  if (summary.eventsWithMatches === 0) {
    notes.push(t("summaryNone"));
    return { stats, notes };
  }

  stats.push({
    label: t("statMatches"),
    value: formatRecord(summary.matches),
    sub: t("statRate", { rate: rate(summary.matches.winRate, locale) }),
  });
  // Some events record one game per match, so the two records coincide.
  if (
    summary.games.total > 0 &&
    formatRecord(summary.games) !== formatRecord(summary.matches)
  ) {
    stats.push({
      label: t("statGames"),
      value: formatRecord(summary.games),
      sub: t("statRate", { rate: rate(summary.games.winRate, locale) }),
    });
  }
  stats.push({
    label: t("statFirst"),
    value: number.format(summary.finishes.firstPlace),
    sub: "",
  });
  if (summary.finishes.topQuarterOf > 0) {
    stats.push({
      label: t("statTopQuarter"),
      value: number.format(summary.finishes.topQuarter),
      sub: t("statTopQuarterSub", { count: number.format(summary.finishes.topQuarterOf) }),
    });
  }
  if (summary.bestFinish) {
    const { rank, participants } = summary.bestFinish;
    stats.push({
      label: t("statBest"),
      value: t("statRank", { rank }),
      sub: participants ? t("statBestSub", { players: number.format(participants) }) : "",
    });
  }
  if (summary.firstEventDate && summary.lastEventDate) {
    stats.push({
      label: t("statDates"),
      value: t("statDatesValue", {
        first: monthYear(summary.firstEventDate, locale),
        last: monthYear(summary.lastEventDate, locale),
      }),
      sub: "",
      wide: true,
    });
  }
  if (summary.excludedRounds > 0) {
    notes.push(t("summaryExcluded", { count: summary.excludedRounds }));
  }
  return { stats, notes };
}
