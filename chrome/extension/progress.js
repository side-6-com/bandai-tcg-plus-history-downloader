/** Human label for the step the core is currently fetching. */
export function stepLabel(step, t) {
    switch (step) {
        case "detail":
            return t("stepDetail");
        case "history":
            return t("stepHistory");
        case "standing":
            return t("stepStanding");
        case "deck":
            return t("stepDeck");
    }
}
/** The date part of an event start timestamp, without timezone shifts. */
export function eventDate(startAt) {
    if (!startAt)
        return null;
    const isoDate = startAt.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoDate)
        return isoDate[1];
    const parsed = Date.parse(startAt);
    return Number.isFinite(parsed)
        ? new Date(parsed).toISOString().slice(0, 10)
        : null;
}
/** `Event 37 of 212 · match history`. */
export function eventStatusLine(progress, t) {
    return t("eventLine", {
        index: progress.index,
        total: progress.total,
        step: stepLabel(progress.step, t),
    });
}
/**
 * The event being processed: `2026-08-22 · Event name · Store`. Parts the API
 * did not provide are left out; the result is empty when none are known.
 */
export function eventDetailLine(progress) {
    return [
        eventDate(progress.startAt),
        progress.eventName,
        progress.organizerName,
    ]
        .filter((part) => !!part)
        .join(" · ");
}
export function listStatus(page, totalPages, t) {
    return totalPages
        ? t("listPageOf", { page, total: totalPages })
        : t("listPage", { page });
}
export function progressTitle(index, total) {
    return `${index}/${total}`;
}
function unit(value, name, locale, pad) {
    return new Intl.NumberFormat(locale, {
        style: "unit",
        unit: name,
        unitDisplay: "narrow",
        minimumIntegerDigits: pad ? 2 : 1,
    }).format(value);
}
/** Compact duration for the status line: `45s`, `1m 30s`, `2h 05m`. */
export function formatDuration(ms, locale = "en") {
    if (ms < 1_000)
        return `<${unit(1, "second", locale, false)}`;
    const totalSeconds = Math.max(0, Math.round(ms / 1_000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes === 0)
        return unit(seconds, "second", locale, false);
    if (minutes < 60) {
        return `${unit(minutes, "minute", locale, false)} ${unit(seconds, "second", locale, true)}`;
    }
    const hours = Math.floor(minutes / 60);
    return `${unit(hours, "hour", locale, false)} ${unit(minutes % 60, "minute", locale, true)}`;
}
/**
 * Linear estimate from how long the completed events took. Returns null until
 * at least one event is done, because there is nothing to extrapolate from.
 */
export function estimateRemainingMs(elapsedMs, index, total) {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0)
        return null;
    if (!Number.isInteger(index) ||
        !Number.isInteger(total) ||
        index <= 0 ||
        total <= 0 ||
        index > total) {
        return null;
    }
    return (elapsedMs / index) * (total - index);
}
/** `About 2m 30s left`, or null when no estimate is possible yet. */
export function etaText(elapsedMs, index, total, t, locale = "en") {
    const remaining = estimateRemainingMs(elapsedMs, index, total);
    if (remaining === null)
        return null;
    return t("etaLeft", { time: formatDuration(remaining, locale) });
}
