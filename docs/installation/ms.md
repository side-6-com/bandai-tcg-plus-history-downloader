# Pemasangan

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **Versi pembangunan.** Arahan ini memasang versi pembangunan sambungan. Versi langsung masih disemak oleh penerbit pelayar, jadi ia belum tersedia di kedai pelayar.

Halaman side-6 untuk pemuat turun ini sedang dibina: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader).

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
