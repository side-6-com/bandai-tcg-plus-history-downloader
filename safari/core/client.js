import createClient from "../vendor/openapi-fetch.js";
export class BandaiRequestError extends Error {
    status;
    retryable;
    auth;
    /** The response contained the session token; the run must stop. */
    tokenEcho;
    scope;
    constructor(message, options = {}) {
        super(message, { cause: options.cause });
        this.name = "BandaiRequestError";
        this.status = options.status;
        this.retryable = options.retryable ?? false;
        this.auth = options.auth ?? false;
        this.tokenEcho = options.tokenEcho ?? false;
        this.scope = options.scope ?? "request";
    }
}
/** The caller aborted the run; not a failure of the API or the account. */
export class DownloadCancelledError extends Error {
    constructor(message = "download stopped") {
        super(message);
        this.name = "DownloadCancelledError";
    }
}
function parseRetryAfter(value, now) {
    if (!value)
        return null;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0)
        return Math.round(seconds * 1000);
    const at = Date.parse(value);
    if (Number.isNaN(at))
        return null;
    return Math.max(0, at - now);
}
/** The raw token or its JSON string form (quotes removed). */
function containsToken(text, token) {
    if (text.includes(token))
        return true;
    const escaped = JSON.stringify(token).slice(1, -1);
    return escaped !== token && text.includes(escaped);
}
/**
 * Small serial Bandai TCG+ client. All network behaviour lives here so the
 * downloader can be driven with an injected fetch in tests and in a browser.
 */
export class BandaiApiClient {
    config;
    authToken;
    sleepImpl;
    now;
    signal;
    api;
    state = { lastRequestAt: -Infinity };
    rawTexts = new WeakMap();
    constructor(config, fetchImpl, authToken, sleepImpl, now, userAgent, signal) {
        this.config = config;
        this.authToken = authToken;
        this.sleepImpl = sleepImpl;
        this.now = now;
        this.signal = signal;
        if (!authToken) {
            throw new Error("an X-Authentication token is required");
        }
        this.api = createClient({
            baseUrl: config.baseUrl,
            fetch: fetchImpl,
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
    listMyEvents(gameTitleID, offset) {
        const query = {
            ...(gameTitleID === null ? {} : { game_title_id: gameTitleID }),
            limit: this.config.pageLimit,
            offset,
            past_event_display_flg: this.config.pastEventDisplayFlag,
            selected_tab: this.config.selectedTab,
        };
        return this.send("my-event list", (signal) => this.api.GET("/api/user/my/event", {
            params: { query },
            parseAs: "text",
            signal,
        }));
    }
    getMyEvent(eventID) {
        return this.send("my-event detail", (signal) => this.api.GET("/api/user/my/event/{eventID}", {
            params: { path: { eventID: Number(eventID) } },
            parseAs: "text",
            signal,
        }));
    }
    getEventHistory(eventID) {
        return this.send("event history", (signal) => this.api.GET("/api/user/event/{eventID}/history", {
            params: { path: { eventID: Number(eventID) } },
            parseAs: "text",
            signal,
        }));
    }
    getEventDeck(eventID) {
        return this.send("event deck", (signal) => this.api.GET("/api/user/event/deck/{eventID}", {
            params: { path: { eventID: Number(eventID) } },
            parseAs: "text",
            signal,
        }));
    }
    /**
     * One standings view. `isBracketSingle` false reads the Swiss / round-robin
     * standings, true the single-elimination bracket.
     */
    getEventStanding(eventID, isBracketSingle) {
        return this.send(isBracketSingle ? "event bracket standing" : "event standing", (signal) => this.api.GET("/api/user/event/{eventID}/standing", {
            params: {
                path: { eventID: Number(eventID) },
                query: { is_bracket_single: isBracketSingle },
            },
            parseAs: "text",
            signal,
        }));
    }
    async send(label, call) {
        let lastError;
        for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
            this.throwIfCancelled();
            await this.waitForSlot();
            this.throwIfCancelled();
            this.state.lastRequestAt = this.now();
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
            // A caller abort cancels the request in flight instead of waiting for
            // the timeout; the caller's signal itself is never touched.
            const onAbort = () => controller.abort();
            this.signal?.addEventListener("abort", onAbort, { once: true });
            let response;
            let text;
            try {
                const result = await call(controller.signal);
                response = result.response;
                text = this.rawTexts.get(response) ?? result.data ?? "";
            }
            catch (error) {
                lastError = error;
                if (this.signal?.aborted)
                    throw new DownloadCancelledError();
                if (attempt < this.config.maxAttempts) {
                    await this.sleep(this.retryDelay(attempt, null));
                    continue;
                }
                throw new BandaiRequestError(`${label} failed after ${attempt} attempts: ${errorMessage(error)}`, { retryable: true, scope: label, cause: error });
            }
            finally {
                clearTimeout(timer);
                this.signal?.removeEventListener("abort", onAbort);
            }
            // Some fetch implementations still resolve after an abort; never treat
            // that late response as a completed request.
            this.throwIfCancelled();
            if (response.status === 401 || response.status === 403) {
                // Credentials are not retried and stop the run. The body is not
                // surfaced because it can echo account state.
                throw new BandaiRequestError(`${label} was rejected with HTTP ${response.status}; stopping`, { status: response.status, auth: true, scope: label });
            }
            if (!response.ok) {
                const error = new BandaiRequestError(`${label} returned HTTP ${response.status}`, {
                    status: response.status,
                    retryable: response.status === 408 || response.status === 425 ||
                        response.status === 429 || response.status >= 500,
                    scope: label,
                });
                if (!error.retryable || attempt >= this.config.maxAttempts)
                    throw error;
                const retryAfter = parseRetryAfter(response.headers.get("Retry-After"), this.now());
                await this.sleep(this.retryDelay(attempt, retryAfter));
                continue;
            }
            // A response that echoes the credential must never reach storage. The
            // extension's storage checks every write too; checking here stops the run
            // before a list page or event file can be created.
            if (containsToken(text, this.authToken)) {
                throw new BandaiRequestError(`${label} echoed the session token; refusing the response`, { auth: true, tokenEcho: true, scope: label });
            }
            let json;
            let parseError;
            try {
                json = JSON.parse(text);
            }
            catch {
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
    throwIfCancelled() {
        if (this.signal?.aborted)
            throw new DownloadCancelledError();
    }
    /**
     * The injected sleep, cut short when the caller aborts. Rate-limit and
     * Retry-After waits can be long, so a stop must not sit through them.
     */
    sleep(ms) {
        const signal = this.signal;
        if (!signal)
            return this.sleepImpl(ms);
        if (signal.aborted)
            return Promise.reject(new DownloadCancelledError());
        return new Promise((resolve, reject) => {
            const onAbort = () => reject(new DownloadCancelledError());
            signal.addEventListener("abort", onAbort, { once: true });
            this.sleepImpl(ms).then(() => {
                signal.removeEventListener("abort", onAbort);
                resolve();
            }, (error) => {
                signal.removeEventListener("abort", onAbort);
                reject(error);
            });
        });
    }
    /**
     * Delay before retry number `attempt + 1`: exponential backoff starting at
     * the request interval (1×, 2×, 4×…) capped at maxRetryAfterMs, never below
     * the interval, and never shorter than a server Retry-After (also capped).
     */
    retryDelay(attempt, retryAfterMs) {
        const backoff = Math.min(this.config.requestIntervalMs * 2 ** (attempt - 1), this.config.maxRetryAfterMs);
        const retryAfter = Math.min(retryAfterMs ?? 0, this.config.maxRetryAfterMs);
        return Math.max(this.config.requestIntervalMs, backoff, retryAfter);
    }
    async waitForSlot() {
        const elapsed = this.now() - this.state.lastRequestAt;
        // Add 100 ms of jitter (80–120 ms) to the configured minimum interval.
        const jitterMs = 80 + Math.floor(Math.random() * 41);
        const remaining = this.config.requestIntervalMs + jitterMs - elapsed;
        if (Number.isFinite(remaining) && remaining > 0) {
            await this.sleep(remaining);
        }
    }
}
export function errorMessage(error) {
    if (error instanceof Error)
        return error.message;
    return String(error);
}
