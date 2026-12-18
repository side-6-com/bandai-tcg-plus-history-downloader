# Store review justifications

Text for the Chrome Web Store "Privacy practices" tab and Firefox AMO
reviewer notes. Keep it in step with `src/extension/manifest.base.json`.

## Single purpose

Download the signed-in player's own Bandai TCG+ event history, match results
and registered decklists to a zip file on their own computer, and optionally
send that export to side-6, the developer's service that reads it.

## `scripting` permission

**Used for exactly one call**, in `src/extension/token.ts` (`readTokenFromTab`):

```ts
scripting.executeScript({
  target: { tabId },
  func: () => localStorage.getItem("userToken"),
});
```

- Bandai TCG+ has no public API or OAuth flow. Its web app keeps the session
  credential in its own `localStorage.userToken`, and its API only accepts that
  value in an `X-Authentication` header. The extension reads it so the user
  does not have to dig it out of developer tools and paste it in.
- It runs in the page's **isolated world** (never `world: "MAIN"`), so it does
  not touch the page's JavaScript. It reads one key, once per run, only after
  the user clicks "Get my history from Bandai", and only in an already open
  `www.bandai-tcg-plus.com` tab. No other site is ever scripted.
- The value is validated (printable ASCII, at most 4096 characters), held in
  memory for the run and sent only to `api.bandai-tcg-plus.com`. It is never
  stored, logged, shown or written to the zip. The zip and the saved copy are
  refused if any file contains it.
- No other script is injected, and no remote or dynamic code is loaded.

Alternatives that were rejected: a content script (would run on every Bandai
page load, a broader capability), `cookies` (the credential is not a cookie),
and asking the user to paste the token (error-prone, and teaches users to
paste credentials).

## Host permissions (optional, requested at click time)

| Origin                                                                                                           | Why                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `https://www.bandai-tcg-plus.com/*`                                                                              | Lets `scripting` and `tabs.query` reach the open Bandai tab to read `userToken`.                       |
| `https://api.bandai-tcg-plus.com/*`                                                                              | Verifies the signed-in membership number and fetches the user's events, match histories and decklists. |
| `https://upload.side-6.com/*` (production build; staging pins `https://upload-staging.side-6.com/*`)                         | Sends the export to side-6's upload service, only when the user clicks **Send to side-6**.             |

They are optional so nothing is granted until the user asks: the Bandai origins
at the toolbar click, the upload origin at the Send click. On Firefox, the
Send click also requests the optional personallyIdentifyingInfo data grant,
and requests authenticationInfo only when the user chooses **History + token**.
The grant is checked again before posting to honor revocation. The upload origin is
only requested when the upload is configured (an upload key is pinned).

## Data handling

- Collected: the user's own Bandai TCG+ history, which includes opponents'
  player names and membership numbers as Bandai returns them.
- Sent to: Bandai's own API only (the requests are the same ones the Bandai
  app makes), unless the user chooses **Send to side-6**. That upload is
  optional and user-initiated: the export zip is encrypted in the page with
  the `s6up` envelope to side-6's pinned upload key and posted to side-6's
  upload service at the configured upload origin. The developer receives it;
  it is not sold or shared with anyone else.
- Authentication information: the Bandai session token is included in an
  upload only when the user chooses **History + token** and ticks that
  dialog's acknowledgement. Neither is preselected or remembered. With
  **History only** the upload contains the history only, and an archive saved
  to disk never contains the token.
- Personal data: the uploaded zip contains the user's own and other players'
  names and membership numbers, as described above.
- Infrastructure: the upload service runs on Cloudflare (Workers and R2),
  which logs IP addresses as part of serving requests.
- Kept: the extension stores each saved run in IndexedDB under the membership
  number returned by Bandai's profile endpoint. It uses the membership number
  as the saved-run key and the profile's display name only for the signed-in
  line. "Delete saved copy" clears the
  displayed account's run without needing a live Bandai session; starting or
  resuming a download re-verifies the account. Uninstalling clears all saved
  data, and retention cleanup removes runs 30 days after their last write.
  Uploads without a token are a one-time snapshot and take a while to appear
  on side-6; uploads with a token are used to refresh the user's history.
  Imported history is shown publicly on side-6.
- Deletion: to ask for an upload to be deleted, contact
  `privacy@side-6.com` (placeholder until release).
- Not requested: `tabs`, `storage`, `downloads`, `cookies`, `<all_urls>`. The
  extension does not run in private windows.

## Chrome Web Store Limited Use

The extension uses the data it handles only for its single purpose: saving the
user's own Bandai TCG+ history and, when the user asks, sending that export to
side-6 to be read. Data is not sold, is not used for advertising, credit or
lending, and is not transferred to third parties except as needed to provide
those features (Bandai's API and side-6's upload service). This complies with
the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Before release

A privacy policy URL is required for the Chrome Web Store and AMO listings. It
is not set yet, and neither is the real upload origin or the deletion contact.
