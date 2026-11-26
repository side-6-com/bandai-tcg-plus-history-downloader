import createClient, { type Client } from "openapi-fetch";

import type { paths } from "./generated/bandai-api";
import type {
  FetchLike,
  ImporterConfig,
  PastEventDisplayFlag,
  RawHttpResponse,
  Sleep,
} from "./types";

export class BandaiRequestError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  readonly auth: boolean;
  readonly scope: string;

  constructor(
    message: string,
    options: {
      status?: number;
      retryable?: boolean;
      auth?: boolean;
      scope?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "BandaiRequestError";
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    this.auth = options.auth ?? false;
    this.scope = options.scope ?? "request";
  }
}

export class PaginationStalledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaginationStalledError";
  }
}

interface RequestState {
  lastRequestAt: number;
}

type MyEventListQuery = {
  game_title_id?: number;
  limit: number;
  offset: number;
  past_event_display_flg: PastEventDisplayFlag;
  selected_tab: number;
};

function parseRetryAfter(value: string | null, now: number): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const at = Date.parse(value);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - now);
}

/**
 * Small serial Bandai TCG+ client. All network behaviour lives here so the
 * downloader can be driven with an injected fetch in tests and in a browser.
 */
export class BandaiApiClient {
  private readonly api: Client<paths, "application/json">;
  private readonly state: RequestState = { lastRequestAt: -Infinity };
  private readonly rawTexts = new WeakMap<Response, string>();

  constructor(
    private readonly config: ImporterConfig,
    fetchImpl: FetchLike,
    authToken: string,
    private readonly sleep: Sleep,
    private readonly now: () => number,
    userAgent?: string,
  ) {
    if (!authToken) {
      throw new Error("an X-Authentication token is required");
    }
    this.api = createClient<paths>({
      baseUrl: config.baseUrl,
      fetch: fetchImpl as unknown as typeof fetch,
      headers: {
        // The API expects the app's own credential verbatim. Do not add a
        // Bearer prefix, trim it, or log it.
        "X-Authentication": authToken,
        Accept: "application/json",
        ...(userAgent ? { "User-Agent": userAgent } : {}),
      },
    });
    // openapi-fetch consumes a non-2xx body into `error` before callers see it.
    // Reading a clone in middleware keeps the exact response text available for
    // the raw artifact without changing the request/typing path.
    this.api.use({
      onResponse: async ({ response }) => {
        this.rawTexts.set(response, await response.clone().text());
        return response;
      },
    });
  }

  listMyEvents(
    gameTitleID: number | null,
    offset: number,
  ): Promise<RawHttpResponse> {
    const query: MyEventListQuery = {
      ...(gameTitleID === null ? {} : { game_title_id: gameTitleID }),
      limit: this.config.pageLimit,
      offset,
      past_event_display_flg: this.config.pastEventDisplayFlag,
      selected_tab: this.config.selectedTab,
    };

    return this.send("my-event list", (signal) =>
      this.api.GET("/api/user/my/event", {
        params: { query },
        parseAs: "text",
        signal,
      }),
    );
  }

  getMyEvent(eventID: string): Promise<RawHttpResponse> {
    return this.send("my-event detail", (signal) =>
      this.api.GET("/api/user/my/event/{eventID}", {
        params: { path: { eventID: Number(eventID) } },
        parseAs: "text",
        signal,
      }),
    );
  }

  getEventHistory(eventID: string): Promise<RawHttpResponse> {
    return this.send("event history", (signal) =>
      this.api.GET("/api/user/event/{eventID}/history", {
        params: { path: { eventID: Number(eventID) } },
        parseAs: "text",
        signal,
      }),
    );
  }

  getEventDeck(eventID: string): Promise<RawHttpResponse> {
    return this.send("event deck", (signal) =>
      this.api.GET("/api/user/event/deck/{eventID}", {
        params: { path: { eventID: Number(eventID) } },
        parseAs: "text",
        signal,
      }),
    );
  }

  private async send(
    label: string,
    call: (
      signal: AbortSignal,
    ) => Promise<{ data?: string; error?: unknown; response: Response }>,
  ): Promise<RawHttpResponse> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
      await this.waitForSlot();
      this.state.lastRequestAt = this.now();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
      let response: Response;
      let text: string;

      try {
        const result = await call(controller.signal);
        response = result.response;
        text = this.rawTexts.get(response) ?? result.data ?? "";
      } catch (error) {
        lastError = error;
        if (attempt < this.config.maxAttempts) {
          await this.sleep(this.retryDelay(null));
          continue;
        }
        throw new BandaiRequestError(
          `${label} failed after ${attempt} attempts: ${errorMessage(error)}`,
          { retryable: true, scope: label, cause: error },
        );
      } finally {
        clearTimeout(timer);
      }

      if (response.status === 401 || response.status === 403) {
        // Credentials are not retried and stop the run. The body is not
        // surfaced because it can echo account state.
        throw new BandaiRequestError(
          `${label} was rejected with HTTP ${response.status}; stopping`,
          { status: response.status, auth: true, scope: label },
        );
      }

      if (!response.ok) {
        const error = new BandaiRequestError(
          `${label} returned HTTP ${response.status}`,
          {
            status: response.status,
            retryable: response.status === 408 || response.status === 425 ||
              response.status === 429 || response.status >= 500,
            scope: label,
          },
        );
        if (!error.retryable || attempt >= this.config.maxAttempts) throw error;
        const retryAfter = parseRetryAfter(
          response.headers.get("Retry-After"),
          this.now(),
        );
        await this.sleep(this.retryDelay(retryAfter));
        continue;
      }

      let json: unknown;
      let parseError: string | undefined;
      try {
        json = JSON.parse(text);
      } catch {
        parseError = `${label} returned malformed JSON`;
      }

      return {
        status: response.status,
        url: response.url,
        text,
        json,
        parseError,
      };
    }

    throw new BandaiRequestError(`${label} failed: ${errorMessage(lastError)}`, {
      retryable: true,
      scope: label,
      cause: lastError,
    });
  }

  private retryDelay(retryAfterMs: number | null): number {
    const bounded = Math.min(
      retryAfterMs ?? 0,
      this.config.maxRetryAfterMs,
    );
    return Math.max(this.config.requestIntervalMs, bounded);
  }

  private async waitForSlot(): Promise<void> {
    const elapsed = this.now() - this.state.lastRequestAt;
    // Add 100 ms of jitter (80–120 ms) to the configured minimum interval.
    const jitterMs = 80 + Math.floor(Math.random() * 41);
    const remaining = this.config.requestIntervalMs + jitterMs - elapsed;
    if (Number.isFinite(remaining) && remaining > 0) {
      await this.sleep(remaining);
    }
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
