# Instalación

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **Versión de desarrollo.** Estas instrucciones instalan la versión de desarrollo de la extensión. La versión publicada todavía está en revisión por parte de los editores de navegadores, así que aún no está en las tiendas de navegadores.

La página de side-6 para este descargador está en construcción: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader).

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
