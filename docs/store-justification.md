# Store review justifications

Text for the Chrome Web Store "Privacy practices" tab and Firefox AMO
reviewer notes. Keep it in step with `src/extension/manifest.base.json`.

## Single purpose

Download the signed-in player's own Bandai TCG+ event history, match results
and registered decklists to a zip file on their own computer.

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

| Origin | Why |
| --- | --- |
| `https://www.bandai-tcg-plus.com/*` | Lets `scripting` and `tabs.query` reach the open Bandai tab to read `userToken`. |
| `https://api.bandai-tcg-plus.com/*` | Verifies the signed-in membership number and fetches the user's events, match histories and decklists. |

They are optional so nothing is granted until the user clicks the toolbar
button.

## Data handling

- Collected: the user's own Bandai TCG+ history, which includes opponents'
  player names and membership numbers as Bandai returns them.
- Sent to: Bandai's own API only (the requests are the same ones the Bandai
  app makes). Nothing is sent to the developer or any third party.
- Kept: the extension stores each saved run in IndexedDB under the membership
  number returned by Bandai's profile endpoint. It uses the membership number
  as the saved-run key and the profile's display name only for the signed-in
  line. "Delete saved copy" clears the
  displayed account's run without needing a live Bandai session; starting or
  resuming a download re-verifies the account. Uninstalling clears all saved
  data, and retention cleanup removes runs 30 days after their last write.
- Not requested: `tabs`, `storage`, `downloads`, `cookies`, `<all_urls>`. The
  extension does not run in private windows.
