# Output format (cross-repo contract)

This is the contract between the downloader in this repo (the browser
extension) and the Go reader in side-6 (`apps/go-backend/parser/bandaihistory`).

```
<out>/
  manifest.json
  generations/<generation>/
    raw/
      my-events/all/page-<n>.json        (default: no game_title_id filter)
      my-events/game-<id>/page-<n>.json  (when a game_title_id filter is configured)
      my-event-details/<eventID>.json
      event-history/<eventID>.json
      event-decks/<eventID>.json         (only for events with a registered deck)
      event-standings/<eventID>-swiss.json    (is_bracket_single=false, when standings exist)
      event-standings/<eventID>-bracket.json  (is_bracket_single=true, when standings exist)
```

The browser extension wraps this same tree in a zip: the file is named
`bandai-tcg-history-<membership>-<yyyy-mm-dd>.zip` and `<out>` becomes
`<membership>/bandai-tcg-history-<yyyy-mm-dd>/`. The date is the run's UTC
date.

## Opt-in session token

The extension can add one file outside the generations tree:

```
<membership>/bandai-tcg-history-<yyyy-mm-dd>/bandai-tcg-plus-token.json
```

It is written only into an upload the user sends with **History + token**; an
archive saved to disk never contains it:

```json
{
  "schemaVersion": 1,
  "token": "<X-Authentication value>",
  "membershipNumber": "<membership>",
  "exportedAt": "<RFC 3339>"
}
```

`membershipNumber` must be the zip's membership directory. The file is outside
`generations/` so no reader that follows the manifest can mistake it for a
Bandai response. It is never stored in the extension's IndexedDB, never written
to `manifest.json`, and the extension still blocks the export if any downloaded
response contains the token. A reader that does not want the token ignores the
file; side-6's `bandai-history-sync import --staging` stages it and never copies
it into the archive, and the Go collector accepts and ignores it.

Every response body is stored in full and byte-for-byte as received. Each run
gets a fresh `<generation>` directory, so a new download never overwrites the
raw files an older manifest still points at. Every file is written to a
unique temporary file and renamed into place. `manifest.json` is the only
pointer into a generation: it is written first as an explicitly incomplete
manifest (before the first request), republished atomically as artifacts
arrive, and written a final time at the end. An interrupted run therefore
leaves an incomplete manifest, never an old complete manifest mixed with new
raw files.

By default the event list is unfiltered: the request omits `game_title_id`,
so one paginated list covers every game and is saved under `my-events/all/`.
Its `config.gameTitleIDs` is `[]` and each `listPages` entry has an empty
`gameTitleID`. When the run is filtered by game (`config.gameTitleIDs`), one
list is requested per game, saved under `my-events/game-<id>/`, and
`config.gameTitleIDs` holds the requested ids in ascending order.

Events are deduplicated by ID across game lists, so a single run has no
duplicate matches; `listGameTitleIDs` merges the games an event appeared under
(from the record's `game_title_id`, falling back to the queried id). Older
generations may remain on disk; they are unreferenced
by the current manifest and are not read. `manifest.json` (schema version 2)
records the generation, source base URL, the five endpoint paths, the generated
TypeScript spec hash, the effective download configuration, each raw
page/event path, completeness flags, and failures. It contains no credentials.
`complete` is false when any list/detail/history request failed, a required
success/event/rounds field was missing or malformed, or a manifest entry is
marked incomplete. An incomplete run still writes the artifacts it has.

The parser treats the manifest as the authority, not the filesystem: it never
reads a detail or history artifact whose manifest entry is marked
`detailComplete: false` or `historyComplete: false`, even when a stale file
exists at that path.

## Error log

A request that fails after its retries no longer aborts the run: the failure is
recorded in the manifest, every successful response is kept, and the run ends
incomplete. The same failures are collected in one file outside the
`generations/` tree:

```
<membership>/bandai-tcg-history-<yyyy-mm-dd>/bandai-history-errors.ndjson
```

One JSON object per line, the same shape the Go sync writes into the data
repo's own log:

```json
{"at":"2026-12-20T10:00:00.000Z","membership":"0000000001","event":"1001","endpoint":"/api/user/event/{eventID}/history","status":503,"error":"event history failed after 3 attempts: HTTP 503"}
```

`event` is absent for a list failure; `status` is absent when no HTTP response
arrived. The file never holds a token or a response body. Readers ignore it;
side-6's importer copies its lines into `bandai-history-errors.ndjson` at the
data repo root, which is gitignored. A 401/403 is logged like any other failure
rather than stopping the run; a response that echoes the token still stops it.

## Registered decklists

Each event also asks `GET /api/user/event/deck/{eventID}` (skip with
`fetchDecks: false`). Most events do not collect decklists. The
per-event manifest entry records the outcome in `deck`:

- `saved`: the event has a registered deck (`success.registered_deck`); `deckRaw`
  points at the raw response.
- `none`: the event has no registered deck. The API normally answers 200 with
  only the player's own unrelated `my_deck_list` and no `registered_deck`; that
  body is not saved. A 4xx answer is also `none`, not a failure.
- `failed`: the request failed after retries (or returned malformed JSON); this adds a
  `scope: "deck"` entry to `failures` and makes the run incomplete.

`deckFlags` (`accepting`, `registered`) carries the response's
`is_event_deck_registration_accepting` and `is_deck_register`, so a reader can tell an
event whose registration is still open from one that never collected decks. Only
`registered_deck` decides `saved`.

`deck` and `deckRaw` are absent when decks were not requested, and
`counts.decksSaved` counts `saved` events. These are additive fields; the
manifest stays at schema version 2, and readers must ignore fields they do not know.

## Standings

Each event is also asked for both standings views of
`GET /api/user/event/{eventID}/standing`:

- `is_bracket_single=false` → `event-standings/<eventID>-swiss.json`
- `is_bracket_single=true` → `event-standings/<eventID>-bracket.json`

Skip both with `fetchStandings: false`. Each view is recorded per event in the
manifest entry:

```json
"standings": {
  "swiss": { "status": "saved", "raw": "generations/<generation>/raw/event-standings/1001-swiss.json" },
  "bracket": { "status": "none" }
}
```

- `saved`: the API returned standings; `raw` points at the saved response.
- `none`: the event has no standings for that view. The API answers a 400 with
  `validations.match_not_found` = `ECEventStanding001` before the first round is
  paired and while the event is not active; an event that never used a bracket
  (or never used Swiss) also has nothing in that view. The body is not saved and
  this is not a failure.
- `failed`: the request failed after retries (or returned malformed JSON); this
  adds a `scope: "standing"` entry to `failures` and makes the run incomplete.

Both views are requested for every event, except that when the Swiss view
reports `success.only_swiss: true` the event has no bracket, so the bracket view
is not requested and is recorded as `none`. An event with neither view is
complete with two `none` entries. `counts.standingsSaved` counts saved views (so
up to two per event). These are additive fields; the manifest stays at schema
version 2, and readers must ignore fields they do not know.
