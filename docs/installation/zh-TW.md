# 安裝

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **開發版本。** 本說明安裝的是擴充功能的開發版本。正式版本仍在由瀏覽器發行商審核中，因此尚未上架瀏覽器商店。

這個下載器的 side-6 頁面正在建置中：[side-6.com/en/history-downloader](https://side-6.com/en/history-downloader)。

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
