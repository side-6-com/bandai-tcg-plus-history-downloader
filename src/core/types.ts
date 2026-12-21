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
] as const;

/**
 * Export-root file holding one NDJSON line per request that failed after its
 * retries. It sits outside `generations/`, like the token file, so no reader
 * mistakes it for a Bandai response. It is investigation material, not archive
 * data: the Go collector ignores it and the importer copies it into the data
 * repo's own log.
 */
export const ERROR_LOG_FILE_NAME = "bandai-history-errors.ndjson";

/**
 * One line of {@link ERROR_LOG_FILE_NAME}, the cross-repo contract with the Go
 * `bandaihistorysync.HistoryError`. `membership` is "unknown" when the caller
 * had no account context, and `status` is present only when an HTTP response
 * arrived. It never holds a token or a response body.
 */
export interface DownloadErrorEntry {
  at: string;
  membership: string;
  event?: string;
  endpoint: string;
  status?: number;
  error: string;
}

export type PastEventDisplayFlag = "0" | "1";

export interface ImporterConfig {
  baseUrl: string;
  /**
   * Explicit game_title_id filter. `null` (the default) sends no game_title_id,
   * so the API returns every game's events for this account in one list.
   */
  gameTitleIDs: number[] | null;
  selectedTab: number;
  pastEventDisplayFlag: PastEventDisplayFlag;
  pageLimit: number;
  requestIntervalMs: number;
  timeoutMs: number;
  maxAttempts: number;
  maxRetryAfterMs: number;
  maxPages: number;
  /** Also fetch each event's registered decklist (most events have none). */
  fetchDecks: boolean;
  /** Also fetch both standings views (Swiss and single-elimination bracket). */
  fetchStandings: boolean;
}

export interface ConfigOverrides extends Partial<
  Omit<ImporterConfig, "gameTitleIDs">
> {
  gameTitleIDs?: readonly number[];
}

export function resolveConfig(overrides: ConfigOverrides = {}): ImporterConfig {
  const gameTitleIDs =
    overrides.gameTitleIDs === undefined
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
  const pastEventDisplayFlag =
    overrides.pastEventDisplayFlag ?? DEFAULT_PAST_EVENT_DISPLAY_FLAG;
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
    requestIntervalMs:
      overrides.requestIntervalMs ?? DEFAULT_REQUEST_INTERVAL_MS,
    timeoutMs: overrides.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxAttempts: overrides.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    maxRetryAfterMs: overrides.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS,
    maxPages: overrides.maxPages ?? DEFAULT_MAX_PAGES,
    fetchDecks: overrides.fetchDecks ?? true,
    fetchStandings: overrides.fetchStandings ?? true,
  };
}

/** The only browser dependency: a fetch-compatible function. */
export type FetchLike = (input: Request) => Promise<Response>;

/**
 * The importer writes forward-slash relative paths. The Node adapter resolves
 * them under its root directory and makes each file replacement atomic; a
 * browser adapter can back this with OPFS or an in-memory map.
 */
export interface HistoryStorage {
  writeText(path: string, contents: string): Promise<void>;
}

export interface Sleep {
  (ms: number): Promise<void>;
}

export interface DownloadOptions {
  fetch: FetchLike;
  storage: HistoryStorage;
  /** Passed to X-Authentication exactly as supplied. Never read from storage. */
  authToken: string;
  /**
   * The signed-in account's membership number, recorded in the error log. A
   * caller with no account context omits it and the log records "unknown".
   */
  membershipNumber?: string;
  /** Optional human-readable progress output. */
  onProgress?: (message: string) => void;
  /** Structured progress for UIs; emitted at the same points as onProgress. */
  onProgressEvent?: (progress: DownloadProgress) => void;
  /**
   * Aborting stops the run promptly: the in-flight request is cancelled, no
   * new request starts, and the partial manifest is finalized as incomplete so
   * the run can be resumed. The returned result carries a
   * DownloadCancelledError as its fatalError.
   */
  signal?: AbortSignal;
  /**
   * Sent as User-Agent only when set. Browsers forbid overriding it, so the
   * extension leaves this unset.
   */
  userAgent?: string;
  config?: ConfigOverrides;
  sleep?: Sleep;
  now?: () => number;
  /**
   * Unique directory name for this download. Defaults to a timestamp plus a
   * random suffix. Tests may pass a fixed value; it must be a safe path segment.
   */
  generation?: string;
  /**
   * Continue a previous run: reuse its generation and skip every step it
   * already completed. The storage must still hold that run's files.
   */
  resumeFrom?: HistoryManifest;
}

export type DownloadProgress =
  | {
      phase: "lists";
      /** null when the list is not filtered by game title. */
      gameTitleID: number | null;
      /** 1-based page number being fetched. */
      page: number;
      totalPages?: number;
    }
  | {
      phase: "events";
      /** 1-based position in fetch order. */
      index: number;
      total: number;
      eventID: string;
      startAt?: string;
      /** From the event list: the event series title. */
      eventName?: string;
      /** From the event list: the organizer (store) name. */
      organizerName?: string;
      step: "detail" | "history" | "standing" | "deck";
    }
  | { phase: "done"; complete: boolean; failures: number };

export interface RawHttpResponse {
  status: number;
  url: string;
  text: string;
  json: unknown;
  /** Set when the body arrived but was not valid JSON; text is still raw. */
  parseError?: string;
}

export interface FetchFailure {
  scope: "lists" | "detail" | "history" | "standing" | "deck";
  eventID?: string;
  gameTitleID?: string;
  status?: number;
  message: string;
}

export interface ManifestListPage {
  /** Empty when the page came from an unfiltered (all-games) list. */
  gameTitleID: string;
  offset: number;
  limit: number;
  raw: string;
  fetchedAt: string;
}

/**
 * One standings view. "saved": the API returned standings and raw points at
 * the response. "none": the event has no standings for this view (typically a
 * 400 with `ECEventStanding001` before the first round is paired, or a view
 * the event does not use). "failed": the request failed and the run is
 * incomplete.
 */
export interface ManifestStanding {
  status: "saved" | "none" | "failed";
  raw?: string;
}

export interface ManifestEvent {
  eventID: string;
  startAt?: string;
  listGameTitleIDs: string[];
  detailRaw: string;
  historyRaw: string;
  detailComplete: boolean;
  historyComplete: boolean;
  /**
   * Both standings views, keyed by `is_bracket_single`: `swiss` is `false`,
   * `bracket` is `true`. Absent when standings were not requested. Each view is
   * requested once per event; a 4xx with no standings is "none", not a failure.
   */
  standings?: {
    swiss?: ManifestStanding;
    bracket?: ManifestStanding;
  };
  /**
   * Registered decklist. Absent when decks were not requested. "saved": the
   * event has a registered deck and deckRaw points at it. "none": the event
   * has no registered deck; nothing is saved.
   * "failed": the request failed and the run is incomplete.
   */
  deck?: "saved" | "none" | "failed";
  deckRaw?: string;
  /**
   * `is_event_deck_registration_accepting` / `is_deck_register` from the deck
   * response, to tell "registration still open, nothing registered yet" from
   * "closed". `registered_deck` alone decides `deck`; these are context.
   */
  deckFlags?: { accepting?: boolean; registered?: boolean };
  source: string;
}

export interface HistoryManifest {
  schemaVersion: 2;
  generator: string;
  generation: string;
  generatedAt: string;
  complete: boolean;
  source: {
    baseURL: string;
    endpoints: string[];
    apiSpecHash: string | null;
  };
  config: {
    /** Empty when every game was requested (no game_title_id filter). */
    gameTitleIDs: string[];
    selectedTab: number;
    pastEventDisplayFlag: PastEventDisplayFlag;
    pageLimit: number;
    requestIntervalMs: number;
    timeoutMs: number;
    maxAttempts: number;
    fetchDecks: boolean;
    fetchStandings: boolean;
  };
  counts: {
    events: number;
    detailsComplete: number;
    historiesComplete: number;
    /** Events with a saved decklist. Absent in manifests from older runs. */
    decksSaved: number;
    /** Saved standings responses (one per view). Absent in older runs. */
    standingsSaved: number;
    failures: number;
  };
  listPages: ManifestListPage[];
  events: ManifestEvent[];
  failures: FetchFailure[];
}

export interface DownloadResult {
  manifest: HistoryManifest;
  complete: boolean;
  /** Present when the run was cancelled; request failures do not set it. */
  fatalError?: Error;
}
