# Instalação

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **Versão de desenvolvimento.** Estas instruções instalam a versão de desenvolvimento da extensão. A versão publicada ainda está em revisão pelos editores dos navegadores, então ela ainda não está nas lojas dos navegadores.

A página do side-6 para este downloader está sendo construída: [side-6.com/en/history-downloader](https://side-6.com/en/history-downloader).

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
