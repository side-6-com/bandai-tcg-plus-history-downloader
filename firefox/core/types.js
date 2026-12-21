export const DEFAULT_BASE_URL = "https://api.bandai-tcg-plus.com";
export const DEFAULT_SELECTED_TAB = 3;
export const DEFAULT_PAST_EVENT_DISPLAY_FLAG = "1";
export const DEFAULT_PAGE_LIMIT = 100;
export const DEFAULT_REQUEST_INTERVAL_MS = 1000;
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_MAX_RETRY_AFTER_MS = 60_000;
export const DEFAULT_MAX_PAGES = 1_000;
export const HISTORY_ENDPOINTS = [
    "/api/user/my/event",
    "/api/user/my/event/{eventID}",
    "/api/user/event/{eventID}/history",
    "/api/user/event/deck/{eventID}",
    "/api/user/event/{eventID}/standing",
];
/**
 * Export-root file holding one NDJSON line per request that failed after its
 * retries. It sits outside `generations/`, like the token file, so no reader
 * mistakes it for a Bandai response. It is investigation material, not archive
 * data: the Go collector ignores it and the importer copies it into the data
 * repo's own log.
 */
export const ERROR_LOG_FILE_NAME = "bandai-history-errors.ndjson";
export function resolveConfig(overrides = {}) {
    const gameTitleIDs = overrides.gameTitleIDs === undefined
        ? null
        : [...new Set(overrides.gameTitleIDs)];
    if (gameTitleIDs !== null) {
        if (gameTitleIDs.length === 0) {
            throw new Error("at least one game title id is required when filtering");
        }
        for (const id of gameTitleIDs) {
            if (!Number.isInteger(id) || id <= 0) {
                throw new Error(`invalid game title id: ${id}`);
            }
        }
    }
    if (!Number.isInteger(overrides.selectedTab ?? DEFAULT_SELECTED_TAB)) {
        throw new Error("selectedTab must be an integer");
    }
    const pastEventDisplayFlag = overrides.pastEventDisplayFlag ?? DEFAULT_PAST_EVENT_DISPLAY_FLAG;
    if (pastEventDisplayFlag !== "0" && pastEventDisplayFlag !== "1") {
        throw new Error("pastEventDisplayFlag must be 0 or 1");
    }
    const pageLimit = overrides.pageLimit ?? DEFAULT_PAGE_LIMIT;
    if (!Number.isInteger(pageLimit) || pageLimit < 1) {
        throw new Error("pageLimit must be a positive integer");
    }
    return {
        baseUrl: (overrides.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, ""),
        gameTitleIDs,
        selectedTab: overrides.selectedTab ?? DEFAULT_SELECTED_TAB,
        pastEventDisplayFlag,
        pageLimit,
        requestIntervalMs: overrides.requestIntervalMs ?? DEFAULT_REQUEST_INTERVAL_MS,
        timeoutMs: overrides.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxAttempts: overrides.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        maxRetryAfterMs: overrides.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS,
        maxPages: overrides.maxPages ?? DEFAULT_MAX_PAGES,
        fetchDecks: overrides.fetchDecks ?? true,
        fetchStandings: overrides.fetchStandings ?? true,
    };
}
