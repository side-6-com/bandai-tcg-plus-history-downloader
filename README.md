# Bandai TCG+ History Downloader

[![Release](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml)
[![CI](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml)

## Overview

Bandai TCG+ History Downloader is a browser extension that downloads your own
Bandai TCG+ event history, match results and registered decklists into a local
ZIP file, in the layout documented in
[docs/output-format.md](docs/output-format.md). It reads your session from an
already signed-in Bandai TCG+ tab and never stores the token. Nothing leaves
your computer by default: sending the export (and optionally the token) to
[side-6](https://side-6.com) happens only when you choose it, after an explicit
consent dialog. Builds for Chrome, Firefox 142+, Edge, Opera and Safari 17.4+
come from the same source, and every release can be verified: reproducible
archives with SHA-256 checksums, signed build provenance, and the compiled
JavaScript published for auditing.

<details>
<summary>繁體中文</summary>

Bandai TCG+ History Downloader 是一款瀏覽器擴充功能，能將你自己的 Bandai TCG+ 賽事紀錄、對局結果與已登錄牌組下載成本機的 ZIP 檔案，格式依據 docs/output-format.md。它會從已登入的 Bandai TCG+ 分頁讀取你的工作階段，且從不儲存 token。預設情況下任何資料都不會離開你的電腦：只有在你主動選擇、並於明確的同意對話框確認後，才會將匯出內容(以及可選的 token)傳送到 side-6。Chrome、Firefox 142+、Edge、Opera 與 Safari 17.4+ 的版本都來自同一份原始碼，且每個版本都可驗證：可重現的壓縮檔與 SHA-256 校驗碼、簽署的建置來源證明，以及公開供稽核的編譯後 JavaScript。

</details>

<details>
<summary>简体中文</summary>

Bandai TCG+ History Downloader 是一款浏览器扩展，可将你自己的 Bandai TCG+ 赛事记录、对局结果和已登记卡组下载为本机的 ZIP 文件，格式依据 docs/output-format.md。它会从已登录的 Bandai TCG+ 标签页读取你的会话，且从不存储 token。默认情况下任何数据都不会离开你的电脑：只有在你主动选择、并在明确的同意对话框确认后，才会将导出内容(以及可选的 token)发送到 side-6。Chrome、Firefox 142+、Edge、Opera 和 Safari 17.4+ 的构建都来自同一份源代码，且每个版本都可验证：可复现的压缩包与 SHA-256 校验和、签名的构建来源证明，以及公开供审计的编译后 JavaScript。

</details>

<details>
<summary>日本語</summary>

Bandai TCG+ History Downloader は、Bandai TCG+ の自分のイベント履歴、対戦結果、登録済みデッキリストをローカルの ZIP ファイルにダウンロードするブラウザ拡張機能です。出力形式は docs/output-format.md に記載されています。既にサインイン済みの Bandai TCG+ タブからセッションを読み取り、トークンを保存することはありません。既定では何も外部に送信されません。side-6 へのエクスポート(および任意でトークン)の送信は、明示的な同意ダイアログの後、あなたが選択した場合にのみ行われます。Chrome、Firefox 142 以降、Edge、Opera、Safari 17.4 以降向けのビルドは同じソースから生成され、すべてのリリースは検証できます: SHA-256 チェックサム付きの再現可能なアーカイブ、署名されたビルド来歴、監査用に公開されたコンパイル済み JavaScript。

</details>

<details>
<summary>Bahasa Melayu</summary>

Bandai TCG+ History Downloader ialah sambungan pelayar yang memuat turun sejarah acara, keputusan perlawanan dan senarai dek berdaftar Bandai TCG+ anda sendiri ke fail ZIP setempat, mengikut format yang didokumenkan dalam docs/output-format.md. Ia membaca sesi anda daripada tab Bandai TCG+ yang sudah log masuk dan tidak pernah menyimpan token. Secara lalai tiada apa-apa meninggalkan komputer anda: penghantaran eksport (dan pilihan token) ke side-6 hanya berlaku apabila anda memilihnya, selepas dialog persetujuan yang jelas. Binaan untuk Chrome, Firefox 142+, Edge, Opera dan Safari 17.4+ datang daripada sumber yang sama, dan setiap keluaran boleh disahkan: arkib boleh dihasilkan semula dengan checksum SHA-256, provenance binaan bertandatangan, dan JavaScript yang dikompil diterbitkan untuk audit.

</details>

<details>
<summary>Español</summary>

Bandai TCG+ History Downloader es una extensión de navegador que descarga tu propio historial de eventos, resultados de enfrentamientos y listas de mazo registradas de Bandai TCG+ en un archivo ZIP local, con el formato documentado en docs/output-format.md. Lee tu sesión desde una pestaña de Bandai TCG+ ya iniciada y nunca almacena el token. Por defecto nada sale de tu computadora: el envío de la exportación (y opcionalmente del token) a side-6 solo ocurre cuando lo eliges, tras un diálogo de consentimiento explícito. Las compilaciones para Chrome, Firefox 142+, Edge, Opera y Safari 17.4+ provienen del mismo código fuente, y cada versión se puede verificar: archivos reproducibles con sumas SHA-256, procedencia de compilación firmada y el JavaScript compilado publicado para auditoría.

</details>

<details>
<summary>Português (Brasil)</summary>

O Bandai TCG+ History Downloader é uma extensão de navegador que baixa o seu próprio histórico de eventos, resultados de partidas e decklists registradas do Bandai TCG+ em um arquivo ZIP local, no formato documentado em docs/output-format.md. Ela lê a sua sessão de uma aba do Bandai TCG+ já conectada e nunca armazena o token. Por padrão, nada sai do seu computador: o envio da exportação (e opcionalmente do token) para o side-6 só acontece quando você escolhe, após um diálogo de consentimento explícito. As compilações para Chrome, Firefox 142+, Edge, Opera e Safari 17.4+ vêm do mesmo código-fonte, e cada versão pode ser verificada: arquivos reproduzíveis com somas SHA-256, proveniência de compilação assinada e o JavaScript compilado publicado para auditoria.

</details>

Downloads the signed-in player's Bandai TCG+ my-events, event details, match
histories and registered decklists into a local, versioned layout (see
[docs/output-format.md](docs/output-format.md)). Every game's events are
downloaded by default (no `game_title_id` filter). The browser-compatible core
lives in `src/core/` and takes an injected `fetch` and a storage interface; the
browser extension is a thin adapter, and `src/node/storage.ts` is the
filesystem adapter used by the Node-side tests.

- [docs/output-format.md](docs/output-format.md) — output layout and `manifest.json` schema (read by [side-6](https://side-6.com)'s Go report)

```sh
pnpm tsc && pnpm lint && pnpm test
```

The generated client types come from the sibling `../bandai-tcg-go` checkout
(`pnpm generate-types`; `node scripts/generate-api-types.mjs` also accepts
`--input <path>`, `--expect-hash <sha256>` and `--check`). Tests use local
fixtures and injected responses; they never make a live Bandai request.

The download is personal data and includes opponents' names and membership
numbers. Do not commit it or share it.

## Browser extension

The Manifest V3 extension runs the same core in an extension tab and gives you a
zip with the documented layout (`manifest.json` + `generations/<gen>/raw/**`,
including `raw/event-decks/**`). The zip is named
`bandai-tcg-history-<membership>-<yyyy-mm-dd>.zip` and unpacks to
`<membership>/bandai-tcg-history-<yyyy-mm-dd>/`, mirroring the personal archive
layout. The date is the run's UTC date, not the export time.

```sh
pnpm install
pnpm build:extension   # dist/{chrome,firefox,edge,opera,safari}/ and web-artifacts/*.zip
pnpm lint:extension    # Firefox manifest and package checks
pnpm lint              # JavaScript, TypeScript, and extension CSS checks
pnpm release patch     # bump package.json, push the tag; GitHub Actions publishes the release
```

Build from a Git checkout with a valid HEAD. All browser builds include the
full commit SHA, commit date, and tracked working tree status in
`extension/build-info.json`. ZIP files are named
`bandai-tcg-history-<browser>-<version>-<sha>.zip` and the extension UI displays
the first 12 SHA characters. Both append `+dirty` to the SHA when tracked files
have changed. The unversioned `web-artifacts/bandai-tcg-history-<browser>.zip`
symlink points to the latest build.

Every build also writes `web-artifacts/SHA256SUMS`; from that directory,
`sha256sum -c SHA256SUMS` verifies the archives. For a clean checkout the
archives are byte-for-byte reproducible: ZIP entry timestamps are pinned to the
commit date and the build runs in UTC, so a release can be rebuilt anywhere and
its SHA-256 compared.

The built output stays reviewable: `dist/<browser>/` holds one readable `.js`
file per TypeScript source module (comments preserved, under `extension/` and
`core/`, mirroring `src/`), plus the two third-party libraries bundled on their
own under `vendor/`. The UI strings are not compiled into the JS — they ship as
JSON and are fetched at runtime.

- **Chrome:** open `chrome://extensions`, enable Developer mode, choose
  **Load unpacked**, and select `dist/chrome/`.
- **Firefox 142 or later:** open `about:debugging#/runtime/this-firefox`, choose **Load
  Temporary Add-on…**, and select `dist/firefox/manifest.json`. The generated
  zip is unsigned; installing it permanently needs a signed build (or Firefox
  Developer Edition/Nightly with signature checks disabled).
- **Microsoft Edge:** open `edge://extensions`, enable Developer mode, choose
  **Load unpacked**, and select `dist/edge/`.
  [Microsoft's sideloading guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)
- **Opera:** open `opera:extensions`, enable Developer mode, choose
  **Load Unpacked Extension**, and select `dist/opera/`.
  [Opera's testing guide](https://help.opera.com/en/extensions/testing/)
- **Safari 17.4 or later on macOS:** use **Add Temporary Extension** in Safari's
  developer settings if available, and select `dist/safari/`. To create a
  containing app, run the command below on macOS with Xcode, then build and run
  the generated macOS scheme and enable the extension in Safari settings.
  [Apple's testing guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)
  [Apple's packaging guide](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

  Older Xcode releases name the tool `safari-web-extension-converter`. The
  Safari ZIP contains the WebExtension files for packaging. App Store
  distribution requires Apple signing and submission.

### Choosing what to send

The extension page opens on a comparison of two ways to send the history to
side-6, plus a link to only save an archive on this computer:

- **History only** sends a one-time snapshot. To update it, send again.
- **History + token** (recommended, never preselected) also sends the Bandai
  TCG+ session token, so side-6 can add new events every day, time each match
  and round, and rebuild whole-tournament pairings. Its dialog shows the
  warning next to side-6's promise and needs an explicit acknowledgement for
  that send; the acknowledgement is never remembered.

> **Warning.** The session token is equivalent to your Bandai TCG+ login.
> Anyone who has it can act as you: register for or cancel events, or change
> your account. Signing out of Bandai TCG+ in the browser invalidates it.

The token goes only into the encrypted upload, as `bandai-tcg-plus-token.json`
(see [docs/output-format.md](docs/output-format.md)). An archive saved to disk
never contains it. The token is never stored in the extension's IndexedDB,
never written to `manifest.json`, and every downloaded response is checked for
it.

Click the toolbar button. The extension requests access to exactly two Bandai
origins:

- `https://www.bandai-tcg-plus.com/*` — to read the signed-in app's
  `localStorage.userToken` from a Bandai tab.
- `https://api.bandai-tcg-plus.com/*` — to download the history.

The optional upload origin (`UPLOAD_ORIGIN` in
`src/extension/uploadConfig.ts`) is requested separately, from the upload
button's own click.

The request is raised from the click itself (Firefox drops the user gesture
after an await), and only after it is granted does the toolbar button open
`app.html` in a new tab. If the request is denied, no page opens; the next click
asks again. Opening the page never starts a download. A partial or finished saved
copy is continued only when the user chooses **Resume** or **Check for
new events**; a first download waits for **Get my history from Bandai**. So opening the
page can never fetch anything by itself.
If no signed-in Bandai tab is open, it shows setup steps with
**Open Bandai TCG+**, which opens the site in a background tab, checks for the
session right away and again when the tab loads, and keeps polling for the
sign-in, plus **Try again** as a manual fallback. The extension declares only the
`scripting` permission, uses one small background script for the toolbar click,
and declares `incognito: "not_allowed"`. Safari controls private browsing access
in its extension settings. Leave **Allow in Private Browsing** off.

While a download runs, **Stop** halts it immediately and keeps the
partial run, so it can be resumed later without re-fetching completed events.

The token is read with `scripting.executeScript` in the tab's isolated world
(never the main world) and is held in a local variable for one run. It is not
stored or logged. Every downloaded file is checked for the token first; if it
ever appears, the export is blocked. The only place the token can be written is
`bandai-tcg-plus-token.json` inside an upload the user sent with **History +
token**, added after that check. The extension page's own `fetch` talks to the API directly with no
custom `User-Agent`.

The resulting zip is personal data: it includes opponents' names and membership
numbers. Nothing is uploaded unless you choose **Send to side-6** (below).
Firefox gives every install its own
`moz-extension://<uuid>` origin; that per-install origin is a small fingerprint,
though this extension exposes no web-accessible resources to pages.

Saved downloads are kept in the extension's IndexedDB under the TCG+
membership number returned by the signed-in Bandai profile. The extension
uses only the membership number (as the key) and display name from the profile
response. The download page shows the signed-in player's name and membership
number, loads the account from the most recently
used Bandai tab and rechecks it on focus. Starting or resuming a download
re-verifies the current account. Saving the saved copy to disk or deleting it uses
the account already shown, so both work after the Bandai tab is closed. A renewed session for the same
membership number can resume its saved run. **Delete saved copy** clears the
displayed account's run after a confirmation dialog. Uninstalling removes all
saved data, and opening the download page purges runs with no writes in the last
30 days. Runs from versions before 0.3.0 stay unassigned until the retention
cleanup.

### Send to side-6

The two send options send the archive to [side-6](https://side-6.com) and work
only when at least one upload key is pinned in
`src/extension/uploadConfig.ts`; until then the comparison is shown with both
send buttons disabled and a note, and only **Just save an archive to this
computer** runs. The send dialog's button asks for the upload origin first,
then downloads, then encrypts and sends without another click. A download that
fails or finishes with failed requests is never sent on its own: the page
stops and offers to resume, **Send anyway**, or save to disk, and a resumed
run waits for **Send to side-6**. A retry after a failed send posts the exact
bytes of the first attempt. The zip is sealed into the `s6up` envelope with side-6's pinned key
(`src/core/envelope.ts`) and posted to `<UPLOAD_ORIGIN>/v1/uploads`; a network
error retries once with the same sealed bytes. If the response is lost, the
extension can show the matching receipt UUID even when it cannot confirm
delivery. The request and receipt read each have a 30-second limit. On Firefox,
sending asks for optional personal data permission and also requests
authentication data permission for **History + token**.

Store review text, including why `scripting` is needed, is in
[docs/store-justification.md](docs/store-justification.md).

Committed fixtures and the generated API spec are synthetic: the generator
strips the source spec's captured examples, and
`test/fixtures-no-real-data.test.ts` fails on real-looking membership numbers,
contact details or example data.

## Verifying releases

Nothing here has to be taken on faith. Every release archive is reproducible
from its source tag, carries a SHA-256 checksum and a signed build provenance
attestation, and the compiled JavaScript is published as `v*-dist` tags for
reading and diffing. The full walkthrough is in
[docs/verifying-releases.md](docs/verifying-releases.md).

## Languages

The download page and the extension's name use the browser's language:
English, 繁體中文 (`zh-TW`), 简体中文 (`zh-CN`), 日本語 (`ja`), Bahasa Melayu (`ms`)
Español (`es`) and Português do Brasil (`pt-BR`; other Portuguese also maps here). Any other language falls back to English. The translations are
first drafts and need review by native speakers before a store release.

- UI strings: `src/extension/i18n/locales/<locale>.json`, flat `key: text` with
  `{name}` placeholders. English is the reference; a test fails if another locale
  has different keys or placeholders. The built extension fetches these files at
  runtime (`src/extension/i18n/page.ts`); they are never bundled into the JS.
- Extension name, description and toolbar title (read by the browser, not our code):
  `src/extension/_locales/<locale>/messages.json`.
- To add a language: add both files, then register the locale in
  `src/extension/i18n/index.ts` (`LOCALES`, `resolveLocale`).

## Behaviour notes

- A signed-in Bandai TCG+ tab must be open when a download **starts**: the extension
  reads your session from that tab once. After that the tab can be closed.
- While it runs, the download keeps a copy of every response in the extension's own
  IndexedDB (no extra permission; web pages cannot see it). If the download stops
  (closed page, expired session, network), reopen the download page and choose
  **Resume** (or **Check for new events** after a finished one): events already saved are not requested again. The copy stays
  until you choose **Delete saved copy** or **Start over**. It is personal data at
  rest in your browser profile. The session token is never stored (the pages say so), and a response
  that echoes it is refused instead of saved.
- After a download the page shows a brief summary (events attended, match and game record, win rate, first-place and top-quarter finishes). It re-implements a small subset of the side-6 `bandai-history` report in `src/extension/summary.ts` and is checked against that report's output in `test/extension-summary.test.ts`; if the report's counting rules change, regenerate `test/fixtures/go-report-overall.json`.
- The download page lists what the archive contains under "What the archive
  contains". Keep that list in sync with `docs/output-format.md` when endpoints change.
