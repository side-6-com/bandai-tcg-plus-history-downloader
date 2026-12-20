# Bandai TCG+ History Downloader

[![Release](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml)
[![CI](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml)

## Overview

A browser extension that saves your Bandai TCG+ event history, match results,
standings and decklists to a ZIP file on your computer
([format](docs/output-format.md)).

- **Private by default.** It reads your session from a signed-in Bandai TCG+
  tab and never stores the token. Nothing is sent to
  [side-6](https://side-6.com) unless you choose to, after a consent dialog,
  and uploads are end-to-end encrypted (P-256 ECDH + AES-256-GCM) to side-6's
  pinned key.
- **Every browser.** Chrome, Firefox 142+, Edge, Opera and Safari 17.4+, from
  one source.
- **Verifiable.** Reproducible builds, SHA-256 checksums, signed provenance,
  and readable compiled JavaScript.

See [Installation](#installation) to load it into your browser.

<details>
<summary>繁體中文</summary>

一款瀏覽器擴充功能，可將你的 Bandai TCG+ 賽事紀錄、對局結果與牌組存成電腦上的 ZIP 檔。

- **預設保護隱私。** 從已登入的 Bandai TCG+ 分頁讀取工作階段，從不儲存 token。除非你在同意對話框中主動選擇，否則不會傳送任何資料到 side-6；上傳內容會以 side-6 的固定公鑰進行端對端加密(P-256 ECDH + AES-256-GCM)。
- **支援各大瀏覽器。** Chrome、Firefox 142+、Edge、Opera 與 Safari 17.4+，同一份原始碼。
- **可驗證。** 可重現的建置、SHA-256 校驗碼、簽署的來源證明，以及可閱讀的編譯後 JavaScript。

載入瀏覽器的方式請見[安裝說明](docs/installation/zh-TW.md)。

</details>

<details>
<summary>简体中文</summary>

一款浏览器扩展，可将你的 Bandai TCG+ 赛事记录、对局结果和卡组保存为电脑上的 ZIP 文件。

- **默认保护隐私。** 从已登录的 Bandai TCG+ 标签页读取会话，从不存储 token。除非你在同意对话框中主动选择，否则不会向 side-6 发送任何数据；上传内容会使用 side-6 的固定公钥进行端到端加密(P-256 ECDH + AES-256-GCM)。
- **支持各大浏览器。** Chrome、Firefox 142+、Edge、Opera 和 Safari 17.4+，同一份源代码。
- **可验证。** 可复现的构建、SHA-256 校验和、签名的来源证明，以及可阅读的编译后 JavaScript。

加载到浏览器的方法请见[安装说明](docs/installation/zh-CN.md)。

</details>

<details>
<summary>日本語</summary>

Bandai TCG+ のイベント履歴、対戦結果、デッキリストを ZIP ファイルとしてパソコンに保存するブラウザ拡張機能です。

- **既定でプライベート。** サインイン済みの Bandai TCG+ タブからセッションを読み取り、トークンは保存しません。同意ダイアログで選択しない限り、side-6 には何も送信されません。アップロードは side-6 の固定公開鍵でエンドツーエンド暗号化されます(P-256 ECDH + AES-256-GCM)。
- **主要ブラウザに対応。** Chrome、Firefox 142 以降、Edge、Opera、Safari 17.4 以降を同じソースから。
- **検証可能。** 再現可能なビルド、SHA-256 チェックサム、署名付きの来歴、読めるコンパイル済み JavaScript。

ブラウザーへの読み込み方は[インストール手順](docs/installation/ja.md)をご覧ください。

</details>

<details>
<summary>Bahasa Melayu</summary>

Sambungan pelayar yang menyimpan sejarah acara, keputusan perlawanan dan senarai dek Bandai TCG+ anda ke fail ZIP di komputer anda.

- **Peribadi secara lalai.** Ia membaca sesi daripada tab Bandai TCG+ yang sudah log masuk dan tidak pernah menyimpan token. Tiada apa-apa dihantar ke side-6 melainkan anda memilihnya dalam dialog persetujuan, dan muat naik disulitkan hujung ke hujung dengan kunci side-6 yang dipin (P-256 ECDH + AES-256-GCM).
- **Semua pelayar.** Chrome, Firefox 142+, Edge, Opera dan Safari 17.4+, daripada satu sumber.
- **Boleh disahkan.** Binaan boleh dihasilkan semula, checksum SHA-256, provenance bertandatangan, dan JavaScript terkompil yang boleh dibaca.

Lihat [arahan pemasangan](docs/installation/ms.md) untuk memuatkannya dalam pelayar anda.

</details>

<details>
<summary>Español</summary>

Una extensión de navegador que guarda tu historial de eventos, resultados de partidas y listas de mazo de Bandai TCG+ en un archivo ZIP en tu computadora.

- **Privada por defecto.** Lee tu sesión desde una pestaña de Bandai TCG+ ya iniciada y nunca guarda el token. No se envía nada a side-6 salvo que lo elijas en un diálogo de consentimiento, y las subidas se cifran de extremo a extremo con la clave fijada de side-6 (P-256 ECDH + AES-256-GCM).
- **Todos los navegadores.** Chrome, Firefox 142+, Edge, Opera y Safari 17.4+, desde un mismo código fuente.
- **Verificable.** Compilaciones reproducibles, sumas SHA-256, procedencia firmada y JavaScript compilado legible.

Consulta las [instrucciones de instalación](docs/installation/es.md) para cargarla en tu navegador.

</details>

<details>
<summary>Português (Brasil)</summary>

Uma extensão de navegador que salva seu histórico de eventos, resultados de partidas e decklists do Bandai TCG+ em um arquivo ZIP no seu computador.

- **Privada por padrão.** Lê sua sessão de uma aba do Bandai TCG+ já conectada e nunca armazena o token. Nada é enviado ao side-6, a menos que você escolha em um diálogo de consentimento, e os envios são criptografados de ponta a ponta com a chave fixada do side-6 (P-256 ECDH + AES-256-GCM).
- **Todos os navegadores.** Chrome, Firefox 142+, Edge, Opera e Safari 17.4+, a partir do mesmo código-fonte.
- **Verificável.** Compilações reproduzíveis, somas SHA-256, proveniência assinada e JavaScript compilado legível.

Veja as [instruções de instalação](docs/installation/pt-BR.md) para carregá-la no seu navegador.

</details>

## Installation

> **Development version.** These instructions install the development build
> of the extension. The live version is still being reviewed by browser
> publishers, so it is not in the browser stores yet.

side-6: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader)

Installation instructions by language: [Installation instructions](docs/installation/en.md) · [安裝說明](docs/installation/zh-TW.md) · [安装说明](docs/installation/zh-CN.md) · [インストール手順](docs/installation/ja.md) · [Arahan pemasangan](docs/installation/ms.md) · [Instrucciones de instalación](docs/installation/es.md) · [Instruções de instalação](docs/installation/pt-BR.md).

Build, then load the folder for your browser from `dist/`:

```sh
pnpm install && pnpm build:extension
```

| Browser | Steps | Official guide |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [Load an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [Temporary installation in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [Sideload an extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [Testing extensions](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Safari developer settings → **Add Temporary Extension** → `dist/safari/` | [Running your Safari web extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox:** the zip is unsigned; a permanent install needs a signed build
  (or Developer Edition/Nightly with signature checks off).
- **Safari app:** run the command below with Xcode, build the generated macOS
  scheme and enable the extension in Safari settings
  ([packaging guide](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)).
  Older Xcode names the tool `safari-web-extension-converter`; App Store
  distribution needs Apple signing.

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- Leave **Allow in Private Browsing** off (`incognito: "not_allowed"`).

Then sign in to Bandai TCG+ in a tab and click the toolbar button.

> The download is personal data and includes opponents' names and membership
> numbers. Do not commit or share it.

## Documentation

- [How it works](docs/how-it-works.md) — permissions, token handling, saved copies, sending to side-6
- [Output format](docs/output-format.md) — archive layout and `manifest.json` schema
- [Verifying releases](docs/verifying-releases.md) — reproducible builds, checksums, provenance
- [Development](docs/development.md) — build, test, API types, translations
- [Store justification](docs/store-justification.md) — review text for browser stores
