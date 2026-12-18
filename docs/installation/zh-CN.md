# 安装

[English](en.md) · [繁體中文](zh-TW.md) · [简体中文](zh-CN.md) · [日本語](ja.md) · [Bahasa Melayu](ms.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md)

> **开发版本。** 本说明安装的是扩展的开发版本。正式版本仍在由浏览器发行商审核中，因此尚未上架浏览器商店。

这个下载器的 side-6 页面正在建设中：[side-6.com/en/history-downloader](https://side-6.com/en/history-downloader)。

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
