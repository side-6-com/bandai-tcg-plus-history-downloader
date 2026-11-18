import type { Translate } from "./i18n";
import { formatRecord, type HistorySummary } from "./summary";

function rate(value: number | null, locale: string): string {
  if (value === null) return "–";
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/** The lines of the brief report, in display order. Empty parts are omitted. */
export function summaryLines(summary: HistorySummary, t: Translate, locale = "en"): string[] {
  const lines = [
    t("summaryEvents", {
      total: summary.eventsDownloaded,
      withResults: summary.eventsWithMatches,
    }),
  ];
  if (summary.eventsWithMatches === 0) {
    lines.push(t("summaryNone"));
    return lines;
  }
  if (summary.firstEventDate && summary.lastEventDate) {
    lines.push(
      t("summaryRange", {
        first: summary.firstEventDate,
        last: summary.lastEventDate,
      }),
    );
  }
  lines.push(
    t("summaryMatches", {
      record: formatRecord(summary.matches),
      rate: rate(summary.matches.winRate, locale),
      total: summary.matches.total,
    }),
  );
  // Some events record one game per match, so the two records coincide.
  const gamesAddInfo =
    summary.games.total > 0 &&
    formatRecord(summary.games) !== formatRecord(summary.matches);
  if (gamesAddInfo) {
    lines.push(
      t("summaryGames", {
        record: formatRecord(summary.games),
        rate: rate(summary.games.winRate, locale),
      }),
    );
  }
  lines.push(t("summaryFirst", { count: summary.finishes.firstPlace }));
  if (summary.finishes.topQuarterOf > 0) {
    lines.push(
      t("summaryTopQuarter", {
        count: summary.finishes.topQuarter,
        of: summary.finishes.topQuarterOf,
      }),
    );
  }
  if (summary.bestFinish) {
    const { rank, participants } = summary.bestFinish;
    lines.push(
      participants
        ? t("summaryBest", { rank, players: participants })
        : t("summaryBestNoField", { rank }),
    );
  }
  if (summary.excludedRounds > 0) {
    lines.push(t("summaryExcluded", { count: summary.excludedRounds }));
  }
  return lines;
}
