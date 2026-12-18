# Installation

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **Development version.** These instructions install the development build
> of the extension. The live version is still being reviewed by browser
> publishers, so it is not in the browser stores yet.

The side-6 page for this downloader is being built: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader).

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
