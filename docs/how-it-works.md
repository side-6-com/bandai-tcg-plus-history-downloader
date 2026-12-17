# How the extension works

## Opening the page

Clicking the toolbar button requests exactly two Bandai origins, from the click
itself (Firefox drops the user gesture after an `await`):

- `https://www.bandai-tcg-plus.com/*` — to read `localStorage.userToken` from a
  signed-in tab.
- `https://api.bandai-tcg-plus.com/*` — to download the history.

Only once granted does `app.html` open in a new tab; if denied, nothing opens
and the next click asks again. The only declared permission is `scripting`
(justified in [store-justification.md](store-justification.md)), plus one
small background script for the toolbar click.

Opening the page never fetches anything. A first download waits for **Get my
history from Bandai**; a saved copy continues only on **Resume** or **Check
for new events**. With no signed-in Bandai tab, the page shows setup steps:
**Open Bandai TCG+** opens the site in a background tab and polls for the
sign-in; **Try again** is the manual fallback.

## The session token

- Read with `scripting.executeScript` in the tab's isolated world (never the
  main world), held in a local variable for one run, never stored or logged.
- Never written to IndexedDB or `manifest.json`. Every downloaded response is
  checked for it; if it appears, the export is blocked.
- The only place it can be written is `bandai-tcg-plus-token.json` inside an
  encrypted upload sent with **History + token**, added after that check. An
  archive saved to disk never contains it.
- API requests use the page's own `fetch`, with no custom `User-Agent`.

> **Warning.** The session token is equivalent to your Bandai TCG+ login.
> Anyone who has it can act as you: register for or cancel events, or change
> your account. Signing out of Bandai TCG+ in the browser invalidates it.

## Downloading and saved copies

- A signed-in Bandai tab must be open when a download **starts**; it can be
  closed afterwards.
- Every response is kept in the extension's IndexedDB (no extra permission;
  pages cannot see it), keyed by the membership number from the Bandai
  profile. Only the membership number and display name are used from the
  profile.
- **Stop** halts immediately and keeps the partial run. **Resume** (or **Check
  for new events** after a finished run) skips events already saved. A renewed
  session for the same membership number can resume.
- The page shows the account from the most recently used Bandai tab and
  rechecks it on focus; starting or resuming re-verifies it. **Save archive to
  disk** and **Delete saved copy** (with a confirmation) use the account
  already shown, so they work after the Bandai tab is closed.
- Retention: runs with no writes in 30 days are purged when the page opens;
  uninstalling removes everything. Runs from before 0.3.0 stay unassigned
  until that cleanup.
- The saved copy is personal data at rest in your browser profile.

The zip is named `bandai-tcg-history-<membership>-<yyyy-mm-dd>.zip` (UTC run
date) and unpacks to `<membership>/bandai-tcg-history-<yyyy-mm-dd>/`; see
[output-format.md](output-format.md).

After a download the page shows a short summary (events, match and game
record, win rate, first-place and top-quarter finishes). `src/extension/summary.ts`
re-implements a subset of side-6's `bandai-history` report and is checked
against it in `test/extension-summary.test.ts`; regenerate
`test/fixtures/go-report-overall.json` if the report's rules change. Keep the
page's "What the archive contains" list in sync with `output-format.md`.

## Sending to side-6

The page compares two options, plus **Just save an archive to this computer**:

- **History only** — a one-time snapshot; send again to update.
- **History + token** (recommended, never preselected) — also sends the token
  so side-6 can add new events daily, time matches and rounds, and rebuild
  tournament pairings. Its dialog shows the warning above beside side-6's
  promise and needs a fresh acknowledgement every time.

Sending works only when an upload key is pinned in
`src/extension/uploadConfig.ts`; otherwise both send buttons are disabled. The
upload origin (`UPLOAD_ORIGIN`) is requested from the send button's own click,
then the extension downloads, encrypts and sends without another click. On
Firefox it also asks for the personal-data permission (and authentication-data
for **History + token**).

- A download that fails or has failed requests is never sent automatically:
  the page offers resume, **Send anyway**, or save to disk.
- The zip is sealed into the `s6up` envelope with side-6's pinned key
  (`src/core/envelope.ts`) and posted to `<UPLOAD_ORIGIN>/v1/uploads`. A
  network error retries once with the same sealed bytes; a retry after a
  failed send reuses the first attempt's bytes.
- Request and receipt reads each time out after 30 seconds. If the response is
  lost, the receipt UUID can still be shown.

## Privacy notes

The archive includes opponents' names and membership numbers: do not commit or
share it. On Firefox, each install's `moz-extension://<uuid>` origin is a small
fingerprint, though the extension exposes no web-accessible resources.
