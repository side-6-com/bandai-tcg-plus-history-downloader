import { BandaiApiClient, BandaiRequestError, DownloadCancelledError, errorMessage, } from "./client.js";
import { BANDAI_API_SPEC_META } from "./generated/bandai-api.meta.js";
import { resolveConfig, ERROR_LOG_FILE_NAME, HISTORY_ENDPOINTS } from "./types.js";
const SOURCE = "bandai-tcg-plus";
const GENERATOR = "bandai-tcg-api-importer/2";
const GENERATION_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/**
 * The two standings views, keyed by `is_bracket_single`: `swiss` is false
 * (Swiss / round-robin), `bracket` is true (single elimination).
 */
const STANDING_VIEWS = [
    { key: "swiss", isBracketSingle: false },
    { key: "bracket", isBracketSingle: true },
];
/** The endpoint each failure scope requested, for the error log. */
const SCOPE_ENDPOINTS = {
    lists: "/api/user/my/event",
    detail: "/api/user/my/event/{eventID}",
    history: "/api/user/event/{eventID}/history",
    standing: "/api/user/event/{eventID}/standing",
    deck: "/api/user/event/deck/{eventID}",
};
function randomSuffix() {
    const crypto = globalThis.crypto;
    if (crypto?.getRandomValues) {
        const bytes = crypto.getRandomValues(new Uint8Array(6));
        return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    return Math.random().toString(16).slice(2, 14).padEnd(12, "0");
}
function createGeneration(now, supplied) {
    const value = supplied ?? `g-${now}-${randomSuffix()}`;
    if (!GENERATION_SEGMENT.test(value)) {
        throw new Error(`invalid generation name: ${value}`);
    }
    return value;
}
function object(value) {
    return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : null;
}
function array(value) {
    return Array.isArray(value) ? value : null;
}
function numericID(value) {
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        return String(value);
    }
    if (typeof value === "string" && /^[1-9]\d*$/.test(value))
        return value;
    return null;
}
function totalOf(value) {
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
        return value;
    }
    if (typeof value === "string" && /^\d+$/.test(value))
        return Number(value);
    return null;
}
function requireSuccess(payload, label) {
    const root = object(payload);
    const success = root && object(root.success);
    if (!success)
        throw new Error(`${label} returned no success object`);
    return success;
}
function requireDetail(payload, label) {
    const success = requireSuccess(payload, label);
    if (!object(success.event)) {
        throw new Error(`${label} returned no success.event object`);
    }
    return success;
}
function requireHistory(payload, label) {
    const success = requireSuccess(payload, label);
    if (!object(success.event)) {
        throw new Error(`${label} returned no success.event object`);
    }
    if (!array(success.rounds)) {
        throw new Error(`${label} returned no success.rounds array`);
    }
    return success;
}
/** A 200 standings body carries `success`; an empty standings list is valid. */
function requireStanding(payload, label) {
    return requireSuccess(payload, label);
}
/** A registered deck is `success.registered_deck`; other 200s mean no deck
 * (the body then only lists the player's own unrelated decks). */
function hasRegisteredDeck(payload) {
    const root = object(payload);
    const success = root && object(root.success);
    return !!(success && object(success.registered_deck));
}
function deckFlags(payload) {
    const root = object(payload);
    const success = root && object(root.success);
    if (!success)
        return undefined;
    const flags = {
        ...(typeof success.is_event_deck_registration_accepting === "boolean"
            ? { accepting: success.is_event_deck_registration_accepting }
            : {}),
        ...(typeof success.is_deck_register === "boolean"
            ? { registered: success.is_deck_register }
            : {}),
    };
    return Object.keys(flags).length > 0 ? flags : undefined;
}
/** `success.only_swiss` from a standing response: the event has no bracket. */
function onlySwissStanding(payload) {
    const root = object(payload);
    const success = root && object(root.success);
    return success?.only_swiss === true;
}
function listEvents(payload) {
    const success = requireSuccess(payload, "my-event list");
    const events = array(success.events);
    if (!events)
        throw new Error("my-event list returned no events array");
    return { events, total: totalOf(success.total) };
}
/**
 * The game_title_id carried by a list record. The response uses a numeric
 * string; the number form is accepted too. Unfiltered list queries rely on it
 * to tell which game each event belongs to.
 */
function eventGameTitleID(record) {
    const value = record.game_title_id;
    if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        return String(value);
    }
    if (typeof value === "string" && /^[1-9]\d*$/.test(value))
        return value;
    return null;
}
function failureMessage(error) {
    if (error instanceof BandaiRequestError && error.status) {
        return `${error.message} (HTTP ${error.status})`;
    }
    return errorMessage(error);
}
function formatResponse(response) {
    if (response.parseError || response.json === undefined)
        return response.text;
    return `${JSON.stringify(response.json, null, 2)}\n`;
}
export async function downloadHistory(options) {
    const progress = options.onProgress ?? (() => { });
    const emit = options.onProgressEvent ?? (() => { });
    const config = resolveConfig(options.config);
    const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const now = options.now ?? Date.now;
    const client = new BandaiApiClient(config, options.fetch, options.authToken, sleep, now, options.userAgent, options.signal);
    const resumeFrom = options.resumeFrom;
    if (resumeFrom && resumeFrom.schemaVersion !== 2) {
        throw new Error("cannot resume: unsupported manifest schema version");
    }
    const generation = createGeneration(now(), resumeFrom?.generation ?? options.generation);
    const generationRoot = `generations/${generation}`;
    const deckRawPath = (eventID) => `${generationRoot}/raw/event-decks/${eventID}.json`;
    const standingRawPath = (eventID, view) => `${generationRoot}/raw/event-standings/${eventID}-${view}.json`;
    // Resume keeps the views that already finished (saved or none) and retries
    // the rest. Raw paths are rebuilt rather than trusted from the saved
    // manifest, like every other artifact path.
    const resumedStandings = (id, saved) => {
        const standings = {};
        for (const view of STANDING_VIEWS) {
            const outcome = saved?.[view.key];
            if (outcome?.status === "saved") {
                standings[view.key] = { status: "saved", raw: standingRawPath(id, view.key) };
            }
            else if (outcome?.status === "none") {
                standings[view.key] = { status: "none" };
            }
        }
        return Object.keys(standings).length > 0 ? standings : undefined;
    };
    const failures = [];
    const downloadErrors = [];
    const listPages = [];
    const events = new Map();
    // Display-only labels from the list response. They stay out of the manifest
    // (whose shape is a cross-repo contract); the raw list pages hold them.
    const labels = new Map();
    // Resuming continues the same generation: events whose steps already
    // completed keep their files and are not requested again. Paths are rebuilt
    // rather than trusted from the saved manifest, and failures are retried.
    for (const saved of resumeFrom?.events ?? []) {
        const id = numericID(saved.eventID);
        if (!id)
            continue;
        const event = {
            eventID: id,
            ...(saved.startAt ? { startAt: saved.startAt } : {}),
            listGameTitleIDs: [...saved.listGameTitleIDs],
            detailRaw: `${generationRoot}/raw/my-event-details/${id}.json`,
            historyRaw: `${generationRoot}/raw/event-history/${id}.json`,
            detailComplete: saved.detailComplete === true,
            historyComplete: saved.historyComplete === true,
            ...(saved.deck === "saved" || saved.deck === "none" ? { deck: saved.deck } : {}),
            ...(saved.deckRaw ? { deckRaw: deckRawPath(id) } : {}),
            ...(saved.deckFlags ? { deckFlags: saved.deckFlags } : {}),
            source: SOURCE,
        };
        const standings = resumedStandings(id, saved.standings);
        if (standings)
            event.standings = standings;
        events.set(id, event);
    }
    let fatalError;
    // A user stop is a clean halt, not a failed request: it keeps the partial
    // manifest (so the run can be resumed) and records no failure.
    const cancelIfAborted = () => {
        if (!options.signal?.aborted)
            return false;
        fatalError ??= new DownloadCancelledError();
        return true;
    };
    const recordFailure = (failure, error) => {
        const status = error instanceof BandaiRequestError ? error.status : undefined;
        const entry = status === undefined ? failure : { ...failure, status };
        failures.push(entry);
        downloadErrors.push({
            at: new Date(now()).toISOString(),
            membership: options.membershipNumber ?? "unknown",
            ...(failure.eventID ? { event: failure.eventID } : {}),
            endpoint: SCOPE_ENDPOINTS[failure.scope],
            ...(status === undefined ? {} : { status }),
            error: failure.message,
        });
    };
    // Details are fetched newest-first so a cancelled run prioritizes recent
    // events, while the manifest stays sorted ascending by event id.
    const fetchOrderEvents = () => [...events.values()].sort((a, b) => {
        const leftStart = a.startAt ? Date.parse(a.startAt) : Number.NaN;
        const rightStart = b.startAt ? Date.parse(b.startAt) : Number.NaN;
        if (Number.isFinite(leftStart) && Number.isFinite(rightStart) && leftStart !== rightStart) {
            return rightStart - leftStart;
        }
        if (Number.isFinite(leftStart) && !Number.isFinite(rightStart))
            return -1;
        if (!Number.isFinite(leftStart) && Number.isFinite(rightStart))
            return 1;
        const left = Number(a.eventID);
        const right = Number(b.eventID);
        return right - left || b.eventID.localeCompare(a.eventID);
    });
    const orderedEvents = () => [...events.values()].sort((a, b) => {
        const left = Number(a.eventID);
        const right = Number(b.eventID);
        return left - right || a.eventID.localeCompare(b.eventID);
    });
    // A null filter sends no game_title_id, so one paginated list covers every
    // game. Explicit ids are queried and paginated one game at a time; events
    // seen in more than one list are deduplicated by id below.
    const gameIDs = config.gameTitleIDs === null
        ? [null]
        : [...config.gameTitleIDs].sort((a, b) => a - b);
    const gameLabel = (gameTitleID) => gameTitleID === null ? "all games" : `game ${gameTitleID}`;
    // The manifest is the only pointer into a run's artifacts. Write an
    // incomplete manifest before the first request, then atomically republish it
    // after every artifact so an interrupted run never advertises stale files as
    // complete and no reader can mix generations.
    const manifest = {
        schemaVersion: 2,
        generator: GENERATOR,
        generation,
        generatedAt: new Date(now()).toISOString(),
        complete: false,
        source: {
            baseURL: config.baseUrl,
            endpoints: [...HISTORY_ENDPOINTS],
            apiSpecHash: BANDAI_API_SPEC_META.sourceHash,
        },
        config: {
            gameTitleIDs: gameIDs.flatMap((id) => (id === null ? [] : [String(id)])),
            selectedTab: config.selectedTab,
            pastEventDisplayFlag: config.pastEventDisplayFlag,
            pageLimit: config.pageLimit,
            requestIntervalMs: config.requestIntervalMs,
            timeoutMs: config.timeoutMs,
            maxAttempts: config.maxAttempts,
            fetchDecks: config.fetchDecks,
            fetchStandings: config.fetchStandings,
        },
        counts: {
            events: 0,
            detailsComplete: 0,
            historiesComplete: 0,
            decksSaved: 0,
            standingsSaved: 0,
            failures: 0,
        },
        listPages: [],
        events: [],
        failures: [],
    };
    // A view that returned no standings is complete; one that failed (or was
    // never requested because the run stopped) keeps the run incomplete.
    const standingsComplete = (event) => !config.fetchStandings ||
        STANDING_VIEWS.every((view) => {
            const outcome = event.standings?.[view.key];
            return outcome !== undefined && outcome.status !== "failed";
        });
    const writeManifest = async (final) => {
        const currentEvents = orderedEvents();
        manifest.generatedAt = new Date(now()).toISOString();
        manifest.complete =
            final &&
                !fatalError &&
                failures.length === 0 &&
                currentEvents.every((event) => event.detailComplete &&
                    event.historyComplete &&
                    standingsComplete(event) &&
                    event.deck !== "failed");
        manifest.counts = {
            events: currentEvents.length,
            detailsComplete: currentEvents.filter((event) => event.detailComplete).length,
            historiesComplete: currentEvents.filter((event) => event.historyComplete).length,
            decksSaved: currentEvents.filter((event) => event.deck === "saved").length,
            standingsSaved: currentEvents.reduce((sum, event) => sum +
                STANDING_VIEWS.filter((view) => event.standings?.[view.key]?.status === "saved").length, 0),
            failures: failures.length,
        };
        manifest.listPages = listPages;
        manifest.events = currentEvents;
        manifest.failures = failures;
        await options.storage.writeText("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
        return currentEvents;
    };
    await writeManifest(false);
    pageLoop: for (const gameTitleID of gameIDs) {
        let offset = 0;
        let pageIndex = 0;
        let previousPageKey = null;
        let total = null;
        for (;;) {
            if (cancelIfAborted())
                break pageLoop;
            if (pageIndex >= config.maxPages) {
                recordFailure({
                    scope: "lists",
                    ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                    message: `my-event list for ${gameLabel(gameTitleID)} exceeded ${config.maxPages} pages`,
                });
                break;
            }
            let response;
            progress(`Fetching event list for ${gameLabel(gameTitleID)}, page ${pageIndex + 1} (offset ${offset})...`);
            emit({
                phase: "lists",
                gameTitleID,
                page: pageIndex + 1,
                ...(total === null ? {} : { totalPages: Math.ceil(total / config.pageLimit) }),
            });
            try {
                response = await client.listMyEvents(gameTitleID, offset);
            }
            catch (error) {
                if (cancelIfAborted())
                    break pageLoop;
                recordFailure({
                    scope: "lists",
                    ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                    message: failureMessage(error),
                }, error);
                if (error instanceof BandaiRequestError && error.tokenEcho) {
                    fatalError = error;
                    break pageLoop;
                }
                break;
            }
            const listFolder = gameTitleID === null ? "all" : `game-${gameTitleID}`;
            const rawPath = `${generationRoot}/raw/my-events/${listFolder}/page-${pageIndex}.json`;
            await options.storage.writeText(rawPath, formatResponse(response));
            listPages.push({
                gameTitleID: gameTitleID === null ? "" : String(gameTitleID),
                offset,
                limit: config.pageLimit,
                raw: rawPath,
                fetchedAt: new Date(now()).toISOString(),
            });
            let parsed;
            try {
                if (response.parseError)
                    throw new Error(response.parseError);
                parsed = listEvents(response.json);
            }
            catch (error) {
                recordFailure({
                    scope: "lists",
                    ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                    message: failureMessage(error),
                }, error);
                await writeManifest(false);
                break;
            }
            if (parsed.total !== null)
                total = parsed.total;
            const totalPages = total === null ? null : Math.ceil(total / config.pageLimit);
            progress(`Downloaded event-list page ${pageIndex + 1}${totalPages === null ? " (total pages unknown)" : ` of ${totalPages}`} for ${gameLabel(gameTitleID)}: ${parsed.events.length} events.`);
            if (parsed.events.length === 0) {
                if (total === null || offset < total) {
                    recordFailure({
                        scope: "lists",
                        ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                        message: `my-event list for ${gameLabel(gameTitleID)} returned an empty page at offset ${offset}${total === null ? "" : ` of ${total}`}`,
                    });
                    await writeManifest(false);
                    break;
                }
                await writeManifest(false);
                break;
            }
            const pageIds = [];
            for (const rawEvent of parsed.events) {
                const record = object(rawEvent);
                const id = numericID(record?.id);
                if (!id) {
                    recordFailure({
                        scope: "lists",
                        ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                        message: "my-event list returned an event without a usable id",
                    });
                    continue;
                }
                if (!labels.has(id)) {
                    labels.set(id, {
                        ...(typeof record?.event_series_title === "string" && record.event_series_title !== ""
                            ? { eventName: record.event_series_title }
                            : {}),
                        ...(typeof record?.organizer_name === "string" && record.organizer_name !== ""
                            ? { organizerName: record.organizer_name }
                            : {}),
                    });
                }
                pageIds.push(id);
                // The record names its own game; the queried id is only a fallback for
                // responses that omit game_title_id.
                const recordGameTitleID = record ? eventGameTitleID(record) : null;
                const listedGameTitleID = recordGameTitleID ?? (gameTitleID === null ? null : String(gameTitleID));
                const existing = events.get(id);
                if (existing) {
                    if (listedGameTitleID !== null &&
                        !existing.listGameTitleIDs.includes(listedGameTitleID)) {
                        existing.listGameTitleIDs.push(listedGameTitleID);
                        existing.listGameTitleIDs.sort();
                    }
                }
                else {
                    events.set(id, {
                        eventID: id,
                        ...(typeof record?.start_datetime === "string" &&
                            Number.isFinite(Date.parse(record.start_datetime))
                            ? { startAt: record.start_datetime }
                            : {}),
                        listGameTitleIDs: listedGameTitleID === null ? [] : [listedGameTitleID],
                        detailRaw: `${generationRoot}/raw/my-event-details/${id}.json`,
                        historyRaw: `${generationRoot}/raw/event-history/${id}.json`,
                        detailComplete: false,
                        historyComplete: false,
                        source: SOURCE,
                    });
                }
            }
            await writeManifest(false);
            offset += config.pageLimit;
            pageIndex++;
            if (total !== null && offset >= total)
                break;
            if (total === null && parsed.events.length < config.pageLimit)
                break;
            // A server that ignores the offset returns the same page again. Events
            // already known (another game, or a resumed run) are normal, so only a
            // page identical to the previous one counts as stalled.
            const pageKey = pageIds.join(",");
            const repeated = pageKey === previousPageKey;
            previousPageKey = pageKey;
            if (repeated && total !== null && offset < total) {
                recordFailure({
                    scope: "lists",
                    ...(gameTitleID === null ? {} : { gameTitleID: String(gameTitleID) }),
                    message: `my-event list for ${gameLabel(gameTitleID)} stopped advancing at offset ${offset} of ${total}`,
                });
                break;
            }
        }
    }
    const eventsToFetch = fetchOrderEvents();
    if (!fatalError) {
        eventLoop: for (const [eventIndex, event] of eventsToFetch.entries()) {
            if (cancelIfAborted())
                break eventLoop;
            if (!event.detailComplete) {
                progress(`Fetching event details for event ${event.eventID} (${eventIndex + 1} of ${eventsToFetch.length})...`);
                emit({
                    phase: "events",
                    index: eventIndex + 1,
                    total: eventsToFetch.length,
                    eventID: event.eventID,
                    ...(event.startAt ? { startAt: event.startAt } : {}),
                    ...labels.get(event.eventID),
                    step: "detail",
                });
                try {
                    const detail = await client.getMyEvent(event.eventID);
                    await options.storage.writeText(event.detailRaw, formatResponse(detail));
                    if (detail.parseError)
                        throw new Error(detail.parseError);
                    requireDetail(detail.json, `my-event detail ${event.eventID}`);
                    event.detailComplete = true;
                }
                catch (error) {
                    if (cancelIfAborted())
                        break eventLoop;
                    recordFailure({
                        scope: "detail",
                        eventID: event.eventID,
                        message: failureMessage(error),
                    }, error);
                    if (error instanceof BandaiRequestError && error.tokenEcho) {
                        fatalError = error;
                    }
                }
                await writeManifest(false);
                if (fatalError)
                    break eventLoop;
            }
            if (!event.historyComplete) {
                progress(`Fetching match history for event ${event.eventID} (${eventIndex + 1} of ${eventsToFetch.length})...`);
                emit({
                    phase: "events",
                    index: eventIndex + 1,
                    total: eventsToFetch.length,
                    eventID: event.eventID,
                    ...(event.startAt ? { startAt: event.startAt } : {}),
                    ...labels.get(event.eventID),
                    step: "history",
                });
                try {
                    const history = await client.getEventHistory(event.eventID);
                    await options.storage.writeText(event.historyRaw, formatResponse(history));
                    if (history.parseError)
                        throw new Error(history.parseError);
                    requireHistory(history.json, `event history ${event.eventID}`);
                    event.historyComplete = true;
                }
                catch (error) {
                    if (cancelIfAborted())
                        break eventLoop;
                    recordFailure({
                        scope: "history",
                        eventID: event.eventID,
                        message: failureMessage(error),
                    }, error);
                    if (error instanceof BandaiRequestError && error.tokenEcho) {
                        fatalError = error;
                    }
                }
                await writeManifest(false);
                if (fatalError)
                    break eventLoop;
            }
            if (config.fetchStandings) {
                const standings = (event.standings ??= {});
                // Set by a Swiss view that reports only_swiss: the event has no
                // bracket, so the bracket request would only return a 400.
                let swissOnly = false;
                for (const view of STANDING_VIEWS) {
                    const current = standings[view.key];
                    if (current?.status === "saved" || current?.status === "none")
                        continue;
                    if (view.key === "bracket" && swissOnly) {
                        standings.bracket = { status: "none" };
                        await writeManifest(false);
                        continue;
                    }
                    const viewLabel = view.isBracketSingle ? "bracket standings" : "standings";
                    progress(`Fetching ${viewLabel} for event ${event.eventID} (${eventIndex + 1} of ${eventsToFetch.length})...`);
                    emit({
                        phase: "events",
                        index: eventIndex + 1,
                        total: eventsToFetch.length,
                        eventID: event.eventID,
                        ...(event.startAt ? { startAt: event.startAt } : {}),
                        ...labels.get(event.eventID),
                        step: "standing",
                    });
                    try {
                        const standing = await client.getEventStanding(event.eventID, view.isBracketSingle);
                        if (standing.parseError)
                            throw new Error(standing.parseError);
                        requireStanding(standing.json, `event standing ${event.eventID}`);
                        const rawPath = standingRawPath(event.eventID, view.key);
                        await options.storage.writeText(rawPath, formatResponse(standing));
                        standings[view.key] = { status: "saved", raw: rawPath };
                        if (view.key === "swiss")
                            swissOnly = onlySwissStanding(standing.json);
                    }
                    catch (error) {
                        if (cancelIfAborted())
                            break eventLoop;
                        if (error instanceof BandaiRequestError &&
                            error.status &&
                            !error.auth &&
                            !error.retryable &&
                            error.status >= 400 &&
                            error.status < 500) {
                            // The event has no standings for this view: before the first
                            // round is paired, while the event is not active, or for a view
                            // the event does not use. That is a fact, not a failure.
                            standings[view.key] = { status: "none" };
                        }
                        else {
                            standings[view.key] = { status: "failed" };
                            recordFailure({
                                scope: "standing",
                                eventID: event.eventID,
                                message: failureMessage(error),
                            }, error);
                            if (error instanceof BandaiRequestError && error.tokenEcho) {
                                fatalError = error;
                            }
                        }
                    }
                    await writeManifest(false);
                    if (fatalError)
                        break eventLoop;
                }
            }
            if (!config.fetchDecks || event.deck !== undefined)
                continue;
            progress(`Fetching registered deck for event ${event.eventID} (${eventIndex + 1} of ${eventsToFetch.length})...`);
            emit({
                phase: "events",
                index: eventIndex + 1,
                total: eventsToFetch.length,
                eventID: event.eventID,
                ...(event.startAt ? { startAt: event.startAt } : {}),
                ...labels.get(event.eventID),
                step: "deck",
            });
            try {
                const deck = await client.getEventDeck(event.eventID);
                if (deck.parseError)
                    throw new Error(deck.parseError);
                const flags = deckFlags(deck.json);
                if (flags)
                    event.deckFlags = flags;
                const registered = hasRegisteredDeck(deck.json);
                // Without registered_deck the body only lists the player's own
                // unrelated decks, so it is normally dropped. The exception is a
                // response that claims a registration (is_deck_register) yet carries
                // no deck: keep it so that disagreement can be investigated.
                if (registered || flags?.registered === true) {
                    await options.storage.writeText(deckRawPath(event.eventID), formatResponse(deck));
                    event.deckRaw = deckRawPath(event.eventID);
                }
                event.deck = registered ? "saved" : "none";
            }
            catch (error) {
                if (cancelIfAborted())
                    break eventLoop;
                if (error instanceof BandaiRequestError &&
                    error.status &&
                    !error.auth &&
                    !error.retryable &&
                    error.status >= 400 &&
                    error.status < 500) {
                    // Most events do not collect decklists; the API answers those with
                    // a client error. That is a fact about the event, not a failure.
                    event.deck = "none";
                }
                else {
                    event.deck = "failed";
                    recordFailure({
                        scope: "deck",
                        eventID: event.eventID,
                        message: failureMessage(error),
                    }, error);
                    if (error instanceof BandaiRequestError && error.tokenEcho) {
                        fatalError = error;
                    }
                }
            }
            await writeManifest(false);
            if (fatalError)
                break eventLoop;
        }
    }
    // The error log travels with the archive: one line per failed request, in
    // the same shape the Go sync writes to the data repo. Written before the
    // final manifest so a reader of the zip sees both.
    if (downloadErrors.length > 0) {
        await options.storage.writeText(ERROR_LOG_FILE_NAME, downloadErrors.map((entry) => `${JSON.stringify(entry)}\n`).join(""));
    }
    await writeManifest(true);
    emit({
        phase: "done",
        complete: manifest.complete,
        failures: failures.length,
    });
    return { manifest, complete: manifest.complete, fatalError };
}
