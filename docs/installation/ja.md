# インストール

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **開発版。** この手順では拡張機能の開発版をインストールします。正式版は現在、ブラウザーの提供元による審査中のため、ブラウザーのストアではまだ配布されていません。

このダウンローダーの side-6 ページは現在作成中です: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader)。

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
