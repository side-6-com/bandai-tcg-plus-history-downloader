# Installing a local build

Build first (`pnpm install && pnpm build:extension`), then load the folder for
your browser from `dist/`.

- **Chrome:** `chrome://extensions` → enable Developer mode → **Load unpacked**
  → `dist/chrome/`.
- **Firefox 142+:** `about:debugging#/runtime/this-firefox` → **Load Temporary
  Add-on…** → `dist/firefox/manifest.json`. The zip is unsigned; a permanent
  install needs a signed build (or Developer Edition/Nightly with signature
  checks off).
- **Edge:** `edge://extensions` → enable Developer mode → **Load unpacked** →
  `dist/edge/`.
  ([sideloading guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading))
- **Opera:** `opera:extensions` → enable Developer mode → **Load Unpacked
  Extension** → `dist/opera/`.
  ([testing guide](https://help.opera.com/en/extensions/testing/))
- **Safari 17.4+ (macOS):** use **Add Temporary Extension** in Safari's
  developer settings and select `dist/safari/`. For a containing app, run the
  command below with Xcode, build the generated macOS scheme, and enable the
  extension in Safari settings
  ([testing](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension),
  [packaging](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)).

  ```sh
  xcrun safari-web-extension-packager --macos-only --copy-resources dist/safari
  ```

  Older Xcode names the tool `safari-web-extension-converter`. App Store
  distribution needs Apple signing and submission.

Leave **Allow in Private Browsing** off. The manifest declares
`incognito: "not_allowed"`; Safari controls private access in its own settings.
