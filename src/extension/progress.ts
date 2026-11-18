import type { DownloadProgress } from "../core/types";

export type EventStep = "detail" | "history" | "deck";

/** Human label for the step the core is currently fetching. */
export function stepLabel(step: EventStep): string {
  switch (step) {
    case "detail":
      return "event details";
    case "history":
      return "match history";
    case "deck":
      return "decklist";
  }
}

/** The date part of an event start timestamp, without timezone shifts. */
export function eventDate(startAt: string | undefined): string | null {
  if (!startAt) return null;
  const isoDate = startAt.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDate) return isoDate[1];
  const parsed = Date.parse(startAt);
  return Number.isFinite(parsed)
    ? new Date(parsed).toISOString().slice(0, 10)
    : null;
}

export type EventProgress = Extract<DownloadProgress, { phase: "events" }>;

/** `Event 37 of 212 — 2026-08-22 · match history`. */
export function eventStatusLine(progress: EventProgress): string {
  const date = eventDate(progress.startAt);
  const datePart = date ? ` — ${date}` : "";
  return `Event ${progress.index} of ${progress.total}${datePart} · ${stepLabel(progress.step)}`;
}

export function listStatus(page: number, totalPages?: number): string {
  return totalPages
    ? `Fetching event list — page ${page} of ${totalPages}`
    : `Fetching event list — page ${page}`;
}

export function progressTitle(index: number, total: number): string {
  return `${index}/${total}`;
}

/** Compact duration for the status line: `45s`, `1m 30s`, `2h 05m`. */
export function formatDuration(ms: number): string {
  if (ms < 1_000) return "<1s";
  const totalSeconds = Math.max(0, Math.round(ms / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/**
 * Linear estimate from how long the completed events took. Returns null until
 * at least one event is done, because there is nothing to extrapolate from.
 */
export function estimateRemainingMs(
  elapsedMs: number,
  index: number,
  total: number,
): number | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return null;
  if (
    !Number.isInteger(index) ||
    !Number.isInteger(total) ||
    index <= 0 ||
    total <= 0 ||
    index > total
  ) {
    return null;
  }
  return (elapsedMs / index) * (total - index);
}

/** `~2m 30s left`, or null when no estimate is possible yet. */
export function etaText(
  elapsedMs: number,
  index: number,
  total: number,
): string | null {
  const remaining = estimateRemainingMs(elapsedMs, index, total);
  if (remaining === null) return null;
  return `~${formatDuration(remaining)} left`;
}
