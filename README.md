# Bandai TCG+ History Downloader

[![Release](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml)
[![CI](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml)

## Overview

A browser extension that saves your Bandai TCG+ event history, match results
and decklists to a ZIP file on your computer
([format](docs/output-format.md)).

- **Private by default.** It reads your session from a signed-in Bandai TCG+
  tab and never stores the token. Nothing is sent to
  [side-6](https://side-6.com) unless you choose to, after a consent dialog.
- **Every browser.** Chrome, Firefox 142+, Edge, Opera and Safari 17.4+, from
  one source.
- **Verifiable.** Reproducible builds, SHA-256 checksums, signed provenance,
  and readable compiled JavaScript.

<details>
<summary>繁體中文</summary>

一款瀏覽器擴充功能，可將你的 Bandai TCG+ 賽事紀錄、對局結果與牌組存成電腦上的 ZIP 檔。

- **預設保護隱私。** 從已登入的 Bandai TCG+ 分頁讀取工作階段，從不儲存 token。除非你在同意對話框中主動選擇，否則不會傳送任何資料到 side-6。
- **支援各大瀏覽器。** Chrome、Firefox 142+、Edge、Opera 與 Safari 17.4+，同一份原始碼。
- **可驗證。** 可重現的建置、SHA-256 校驗碼、簽署的來源證明，以及可閱讀的編譯後 JavaScript。

</details>

<details>
<summary>简体中文</summary>

一款浏览器扩展，可将你的 Bandai TCG+ 赛事记录、对局结果和卡组保存为电脑上的 ZIP 文件。

- **默认保护隐私。** 从已登录的 Bandai TCG+ 标签页读取会话，从不存储 token。除非你在同意对话框中主动选择，否则不会向 side-6 发送任何数据。
- **支持各大浏览器。** Chrome、Firefox 142+、Edge、Opera 和 Safari 17.4+，同一份源代码。
- **可验证。** 可复现的构建、SHA-256 校验和、签名的来源证明，以及可阅读的编译后 JavaScript。

</details>

<details>
<summary>日本語</summary>

Bandai TCG+ のイベント履歴、対戦結果、デッキリストを ZIP ファイルとしてパソコンに保存するブラウザ拡張機能です。

- **既定でプライベート。** サインイン済みの Bandai TCG+ タブからセッションを読み取り、トークンは保存しません。同意ダイアログで選択しない限り、side-6 には何も送信されません。
- **主要ブラウザに対応。** Chrome、Firefox 142 以降、Edge、Opera、Safari 17.4 以降を同じソースから。
- **検証可能。** 再現可能なビルド、SHA-256 チェックサム、署名付きの来歴、読めるコンパイル済み JavaScript。

</details>

<details>
<summary>Bahasa Melayu</summary>

Sambungan pelayar yang menyimpan sejarah acara, keputusan perlawanan dan senarai dek Bandai TCG+ anda ke fail ZIP di komputer anda.

- **Peribadi secara lalai.** Ia membaca sesi daripada tab Bandai TCG+ yang sudah log masuk dan tidak pernah menyimpan token. Tiada apa-apa dihantar ke side-6 melainkan anda memilihnya dalam dialog persetujuan.
- **Semua pelayar.** Chrome, Firefox 142+, Edge, Opera dan Safari 17.4+, daripada satu sumber.
- **Boleh disahkan.** Binaan boleh dihasilkan semula, checksum SHA-256, provenance bertandatangan, dan JavaScript terkompil yang boleh dibaca.

</details>

<details>
<summary>Español</summary>

Una extensión de navegador que guarda tu historial de eventos, resultados de partidas y listas de mazo de Bandai TCG+ en un archivo ZIP en tu computadora.

- **Privada por defecto.** Lee tu sesión desde una pestaña de Bandai TCG+ ya iniciada y nunca guarda el token. No se envía nada a side-6 salvo que lo elijas en un diálogo de consentimiento.
- **Todos los navegadores.** Chrome, Firefox 142+, Edge, Opera y Safari 17.4+, desde un mismo código fuente.
- **Verificable.** Compilaciones reproducibles, sumas SHA-256, procedencia firmada y JavaScript compilado legible.

</details>

<details>
<summary>Português (Brasil)</summary>

Uma extensão de navegador que salva seu histórico de eventos, resultados de partidas e decklists do Bandai TCG+ em um arquivo ZIP no seu computador.

- **Privada por padrão.** Lê sua sessão de uma aba do Bandai TCG+ já conectada e nunca armazena o token. Nada é enviado ao side-6, a menos que você escolha em um diálogo de consentimento.
- **Todos os navegadores.** Chrome, Firefox 142+, Edge, Opera e Safari 17.4+, a partir do mesmo código-fonte.
- **Verificável.** Compilações reproduzíveis, somas SHA-256, proveniência assinada e JavaScript compilado legível.

</details>

## Quick start

```sh
pnpm install && pnpm build:extension
```

Then load `dist/<browser>/` as an unpacked extension
([per-browser steps](docs/installing.md)), sign in to Bandai TCG+ in a tab, and
click the toolbar button.

> The download is personal data and includes opponents' names and membership
> numbers. Do not commit or share it.

## Documentation

- [How it works](docs/how-it-works.md) — permissions, token handling, saved copies, sending to side-6
- [Installing](docs/installing.md) — Chrome, Firefox, Edge, Opera, Safari
- [Output format](docs/output-format.md) — archive layout and `manifest.json` schema
- [Verifying releases](docs/verifying-releases.md) — reproducible builds, checksums, provenance
- [Development](docs/development.md) — build, test, API types, translations
- [Store justification](docs/store-justification.md) — review text for browser stores
