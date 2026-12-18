# Bandai TCG+ History Downloader

[![Release](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/release.yml)
[![CI](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/actions/workflows/ci.yml)

## Overview

A browser extension that saves your Bandai TCG+ event history, match results
and decklists to a ZIP file on your computer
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

載入瀏覽器的方式請見[安裝說明](#installation-zh-tw)。

</details>

<details>
<summary>简体中文</summary>

一款浏览器扩展，可将你的 Bandai TCG+ 赛事记录、对局结果和卡组保存为电脑上的 ZIP 文件。

- **默认保护隐私。** 从已登录的 Bandai TCG+ 标签页读取会话，从不存储 token。除非你在同意对话框中主动选择，否则不会向 side-6 发送任何数据；上传内容会使用 side-6 的固定公钥进行端到端加密(P-256 ECDH + AES-256-GCM)。
- **支持各大浏览器。** Chrome、Firefox 142+、Edge、Opera 和 Safari 17.4+，同一份源代码。
- **可验证。** 可复现的构建、SHA-256 校验和、签名的来源证明，以及可阅读的编译后 JavaScript。

加载到浏览器的方法请见[安装说明](#installation-zh-cn)。

</details>

<details>
<summary>日本語</summary>

Bandai TCG+ のイベント履歴、対戦結果、デッキリストを ZIP ファイルとしてパソコンに保存するブラウザ拡張機能です。

- **既定でプライベート。** サインイン済みの Bandai TCG+ タブからセッションを読み取り、トークンは保存しません。同意ダイアログで選択しない限り、side-6 には何も送信されません。アップロードは side-6 の固定公開鍵でエンドツーエンド暗号化されます(P-256 ECDH + AES-256-GCM)。
- **主要ブラウザに対応。** Chrome、Firefox 142 以降、Edge、Opera、Safari 17.4 以降を同じソースから。
- **検証可能。** 再現可能なビルド、SHA-256 チェックサム、署名付きの来歴、読めるコンパイル済み JavaScript。

ブラウザーへの読み込み方は[インストール手順](#installation-ja)をご覧ください。

</details>

<details>
<summary>Bahasa Melayu</summary>

Sambungan pelayar yang menyimpan sejarah acara, keputusan perlawanan dan senarai dek Bandai TCG+ anda ke fail ZIP di komputer anda.

- **Peribadi secara lalai.** Ia membaca sesi daripada tab Bandai TCG+ yang sudah log masuk dan tidak pernah menyimpan token. Tiada apa-apa dihantar ke side-6 melainkan anda memilihnya dalam dialog persetujuan, dan muat naik disulitkan hujung ke hujung dengan kunci side-6 yang dipin (P-256 ECDH + AES-256-GCM).
- **Semua pelayar.** Chrome, Firefox 142+, Edge, Opera dan Safari 17.4+, daripada satu sumber.
- **Boleh disahkan.** Binaan boleh dihasilkan semula, checksum SHA-256, provenance bertandatangan, dan JavaScript terkompil yang boleh dibaca.

Lihat [arahan pemasangan](#installation-ms) untuk memuatkannya dalam pelayar anda.

</details>

<details>
<summary>Español</summary>

Una extensión de navegador que guarda tu historial de eventos, resultados de partidas y listas de mazo de Bandai TCG+ en un archivo ZIP en tu computadora.

- **Privada por defecto.** Lee tu sesión desde una pestaña de Bandai TCG+ ya iniciada y nunca guarda el token. No se envía nada a side-6 salvo que lo elijas en un diálogo de consentimiento, y las subidas se cifran de extremo a extremo con la clave fijada de side-6 (P-256 ECDH + AES-256-GCM).
- **Todos los navegadores.** Chrome, Firefox 142+, Edge, Opera y Safari 17.4+, desde un mismo código fuente.
- **Verificable.** Compilaciones reproducibles, sumas SHA-256, procedencia firmada y JavaScript compilado legible.

Consulta las [instrucciones de instalación](#installation-es) para cargarla en tu navegador.

</details>

<details>
<summary>Português (Brasil)</summary>

Uma extensão de navegador que salva seu histórico de eventos, resultados de partidas e decklists do Bandai TCG+ em um arquivo ZIP no seu computador.

- **Privada por padrão.** Lê sua sessão de uma aba do Bandai TCG+ já conectada e nunca armazena o token. Nada é enviado ao side-6, a menos que você escolha em um diálogo de consentimento, e os envios são criptografados de ponta a ponta com a chave fixada do side-6 (P-256 ECDH + AES-256-GCM).
- **Todos os navegadores.** Chrome, Firefox 142+, Edge, Opera e Safari 17.4+, a partir do mesmo código-fonte.
- **Verificável.** Compilações reproduzíveis, somas SHA-256, proveniência assinada e JavaScript compilado legível.

Veja as [instruções de instalação](#installation-pt-br) para carregá-la no seu navegador.

</details>

## Installation

> **Development version.** These instructions install the development build
> of the extension. The live version is still being reviewed by browser
> publishers, so it is not in the browser stores yet.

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

<a id="installation-zh-tw"></a>

<details>
<summary>繁體中文</summary>

> **開發版本。** 本說明安裝的是擴充功能的開發版本。正式版本仍在由瀏覽器發行商審核中，因此尚未上架瀏覽器商店。

先建置，再從 `dist/` 載入對應瀏覽器的資料夾：

```sh
pnpm install && pnpm build:extension
```

表格中的選單名稱為英文，你的瀏覽器可能會顯示為當地語言。

| 瀏覽器 | 步驟 | 官方指南 |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [載入未封裝的擴充功能](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [在 Firefox 中暫時安裝](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [側載擴充功能](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [測試擴充功能](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Safari 開發者設定 → **Add Temporary Extension** → `dist/safari/` | [執行你的 Safari 網頁擴充功能](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox：** ZIP 檔未簽署；永久安裝需要已簽署的版本（或使用關閉簽章檢查的 Developer Edition／Nightly）。
- **Safari 應用程式：** 使用 Xcode 執行下列指令，建置產生的 macOS scheme，並在 Safari 設定中啟用擴充功能（[封裝指南](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)）。較舊的 Xcode 將此工具命名為 `safari-web-extension-converter`；若要透過 App Store 發佈，需要 Apple 簽署。

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- 保持關閉 **Allow in Private Browsing**（`incognito: "not_allowed"`）。

接著在分頁中登入 Bandai TCG+，然後點選工具列按鈕。

> 下載的內容屬於個人資料，包含對手的姓名與會員編號。請勿提交或分享。

</details>

<a id="installation-zh-cn"></a>

<details>
<summary>简体中文</summary>

> **开发版本。** 本说明安装的是扩展的开发版本。正式版本仍在由浏览器发行商审核中，因此尚未上架浏览器商店。

先构建，再从 `dist/` 加载对应浏览器的文件夹：

```sh
pnpm install && pnpm build:extension
```

表格中的菜单名称为英文，你的浏览器可能会显示为本地语言。

| 浏览器 | 步骤 | 官方指南 |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [加载已解压的扩展程序](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [在 Firefox 中临时安装](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [侧载扩展](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [测试扩展](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Safari 开发者设置 → **Add Temporary Extension** → `dist/safari/` | [运行 Safari 网页扩展](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox：** ZIP 文件未签名；永久安装需要已签名的版本（或使用关闭签名检查的 Developer Edition／Nightly）。
- **Safari 应用：** 用 Xcode 执行下面的命令，构建生成的 macOS scheme，并在 Safari 设置中启用扩展（[打包指南](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)）。较旧的 Xcode 将此工具命名为 `safari-web-extension-converter`；通过 App Store 分发需要 Apple 签名。

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- 保持关闭 **Allow in Private Browsing**（`incognito: "not_allowed"`）。

然后在标签页中登录 Bandai TCG+，并点击工具栏按钮。

> 下载的内容属于个人数据，包含对手的名称和会员编号。请勿提交或分享。

</details>

<a id="installation-ja"></a>

<details>
<summary>日本語</summary>

> **開発版。** この手順では拡張機能の開発版をインストールします。正式版は現在、ブラウザーの提供元による審査中のため、ブラウザーのストアではまだ配布されていません。

ビルドしてから、`dist/` 内の使用するブラウザー用フォルダーを読み込みます:

```sh
pnpm install && pnpm build:extension
```

表内のメニュー名は英語で示しています。ブラウザーの表示言語によっては翻訳されて表示されます。

| ブラウザー | 手順 | 公式ガイド |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [パッケージ化されていない拡張機能を読み込む](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [Firefox での一時的なインストール](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [拡張機能のサイドロード](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [拡張機能のテスト](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Safari の開発者向け設定 → **Add Temporary Extension** → `dist/safari/` | [Safari Web 拡張機能を実行する](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox:** ZIP は署名されていません。恒久的にインストールするには署名済みのビルドが必要です（または署名チェックを無効にした Developer Edition／Nightly を使用します）。
- **Safari アプリ:** Xcode で以下のコマンドを実行し、生成された macOS スキームをビルドして、Safari の設定で拡張機能を有効にします（[パッケージングガイド](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)）。古い Xcode ではツール名が `safari-web-extension-converter` です。App Store で配布するには Apple の署名が必要です。

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- **Allow in Private Browsing** はオフのままにします（`incognito: "not_allowed"`）。

その後、タブで Bandai TCG+ にサインインし、ツールバーのボタンをクリックします。

> ダウンロードされるデータは個人情報で、対戦相手の名前や会員番号が含まれます。コミットしたり共有したりしないでください。

</details>

<a id="installation-ms"></a>

<details>
<summary>Bahasa Melayu</summary>

> **Versi pembangunan.** Arahan ini memasang versi pembangunan sambungan. Versi langsung masih disemak oleh penerbit pelayar, jadi ia belum tersedia di kedai pelayar.

Bina dahulu, kemudian muatkan folder untuk pelayar anda daripada `dist/`:

```sh
pnpm install && pnpm build:extension
```

Nama menu dalam jadual adalah dalam bahasa Inggeris; pelayar anda mungkin memaparkannya dalam bahasa lain.

| Pelayar | Langkah | Panduan rasmi |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [Memuatkan sambungan yang belum dibungkus](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [Pemasangan sementara dalam Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [Sideload sambungan](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [Menguji sambungan](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Tetapan pembangun Safari → **Add Temporary Extension** → `dist/safari/` | [Menjalankan sambungan web Safari anda](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox:** fail ZIP tidak ditandatangani; pemasangan kekal memerlukan binaan yang ditandatangani (atau Developer Edition／Nightly dengan semakan tandatangan dimatikan).
- **Aplikasi Safari:** jalankan arahan di bawah dengan Xcode, bina skema macOS yang dihasilkan dan dayakan sambungan dalam tetapan Safari ([panduan pembungkusan](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)). Xcode lama menamakan alat ini `safari-web-extension-converter`; pengedaran melalui App Store memerlukan tandatangan Apple.

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- Biarkan **Allow in Private Browsing** dimatikan (`incognito: "not_allowed"`).

Kemudian log masuk ke Bandai TCG+ dalam satu tab dan klik butang bar alat.

> Muat turun ini ialah data peribadi dan termasuk nama serta nombor keahlian pihak lawan. Jangan commit atau kongsikannya.

</details>

<a id="installation-es"></a>

<details>
<summary>Español</summary>

> **Versión de desarrollo.** Estas instrucciones instalan la versión de desarrollo de la extensión. La versión publicada todavía está en revisión por parte de los editores de navegadores, así que aún no está en las tiendas de navegadores.

Compila y luego carga la carpeta de tu navegador desde `dist/`:

```sh
pnpm install && pnpm build:extension
```

Los nombres de menú de la tabla están en inglés; tu navegador puede mostrarlos traducidos.

| Navegador | Pasos | Guía oficial |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [Cargar una extensión descomprimida](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [Instalación temporal en Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [Instalar una extensión manualmente (sideload)](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [Probar extensiones](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Ajustes de desarrollador de Safari → **Add Temporary Extension** → `dist/safari/` | [Ejecutar tu extensión web de Safari](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox:** el ZIP no está firmado; para una instalación permanente hace falta una compilación firmada (o Developer Edition/Nightly con la verificación de firmas desactivada).
- **App de Safari:** ejecuta el comando de abajo con Xcode, compila el esquema de macOS generado y activa la extensión en los ajustes de Safari ([guía de empaquetado](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)). Las versiones antiguas de Xcode llaman `safari-web-extension-converter` a la herramienta; distribuir por la App Store requiere firma de Apple.

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- Deja desactivado **Allow in Private Browsing** (`incognito: "not_allowed"`).

Después, inicia sesión en Bandai TCG+ en una pestaña y haz clic en el botón de la barra de herramientas.

> La descarga son datos personales e incluye nombres y números de miembro de tus oponentes. No la subas a un repositorio ni la compartas.

</details>

<a id="installation-pt-br"></a>

<details>
<summary>Português (Brasil)</summary>

> **Versão de desenvolvimento.** Estas instruções instalam a versão de desenvolvimento da extensão. A versão publicada ainda está em revisão pelos editores dos navegadores, então ela ainda não está nas lojas dos navegadores.

Compile e depois carregue a pasta do seu navegador a partir de `dist/`:

```sh
pnpm install && pnpm build:extension
```

Os nomes de menu da tabela estão em inglês; seu navegador pode exibi-los traduzidos.

| Navegador | Passos | Guia oficial |
|---|---|---|
| Chrome | `chrome://extensions` → Developer mode → **Load unpacked** → `dist/chrome/` | [Carregar uma extensão descompactada](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) |
| Firefox 142+ | `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `dist/firefox/manifest.json` | [Instalação temporária no Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) |
| Edge | `edge://extensions` → Developer mode → **Load unpacked** → `dist/edge/` | [Instalar uma extensão manualmente (sideload)](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading) |
| Opera | `opera:extensions` → Developer mode → **Load Unpacked Extension** → `dist/opera/` | [Testar extensões](https://help.opera.com/en/extensions/testing/) |
| Safari 17.4+ | Configurações de desenvolvedor do Safari → **Add Temporary Extension** → `dist/safari/` | [Executar sua extensão web do Safari](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) |

- **Firefox:** o ZIP não é assinado; uma instalação permanente exige uma compilação assinada (ou Developer Edition/Nightly com a verificação de assinaturas desativada).
- **App do Safari:** execute o comando abaixo com o Xcode, compile o esquema macOS gerado e ative a extensão nos ajustes do Safari ([guia de empacotamento](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)). O Xcode antigo chama a ferramenta de `safari-web-extension-converter`; a distribuição pela App Store exige assinatura da Apple.

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

- Deixe **Allow in Private Browsing** desativado (`incognito: "not_allowed"`).

Depois, entre no Bandai TCG+ em uma aba e clique no botão da barra de ferramentas.

> O download são dados pessoais e inclui nomes e números de membro dos seus oponentes. Não faça commit nem compartilhe.

</details>

## Documentation

- [How it works](docs/how-it-works.md) — permissions, token handling, saved copies, sending to side-6
- [Output format](docs/output-format.md) — archive layout and `manifest.json` schema
- [Verifying releases](docs/verifying-releases.md) — reproducible builds, checksums, provenance
- [Development](docs/development.md) — build, test, API types, translations
- [Store justification](docs/store-justification.md) — review text for browser stores
