#!/usr/bin/env node
// Writes the GitHub Release notes for the tag being built to stdout.
// Reads the archives' checksums from web-artifacts/SHA256SUMS.

import { readFile } from "node:fs/promises";

const {
  GITHUB_REF_NAME: tag,
  GITHUB_SHA: sha,
  GITHUB_REPOSITORY: repository,
  GITHUB_SERVER_URL: server,
  GITHUB_RUN_ID: runId,
} = process.env;

if (!tag || !sha || !repository || !server || !runId) {
  console.error("release-notes: run me inside a GitHub Actions job");
  process.exit(1);
}

const checksums = (await readFile(new URL("../web-artifacts/SHA256SUMS", import.meta.url), "utf8")).trim();
const docs = `${server}/${repository}/blob/${tag}`;

console.log(`## ${tag}

[side-6.com instructions](https://side-6.com/en/history-downloader)

[Installation instructions](${docs}/docs/installation/en.md) · [安裝說明](${docs}/docs/installation/zh-TW.md) · [安装说明](${docs}/docs/installation/zh-CN.md) · [インストール手順](${docs}/docs/installation/ja.md) · [Arahan pemasangan](${docs}/docs/installation/ms.md) · [Instrucciones de instalación](${docs}/docs/installation/es.md) · [Instruções de instalação](${docs}/docs/installation/pt-BR.md)

Built by GitHub Actions from commit [\`${sha.slice(0, 12)}\`](${server}/${repository}/commit/${sha}) ([workflow run](${server}/${repository}/actions/runs/${runId})).

### Install

Download the archive for your browser, unpack it, then load the unpacked folder:

| Browser | Steps |
|---|---|
| Chrome | \`chrome://extensions\` → Developer mode → **Load unpacked** → the unpacked folder |
| Edge | \`edge://extensions\` → Developer mode → **Load unpacked** → the unpacked folder |
| Opera | \`opera:extensions\` → Developer mode → **Load Unpacked Extension** → the unpacked folder |
| Firefox 142+ | \`about:debugging#/runtime/this-firefox\` → **Load Temporary Add-on…** → \`manifest.json\` (the signed \`.xpi\`, when attached, installs permanently) |
| Safari 17.4+ | See the README (Xcode packaging) |

This is the development version of the extension. The live version is still being reviewed by browser publishers, so it is not in the browser stores yet. Full instructions, including translations: [README](${docs}/README.md#installation).

### Artifacts (SHA-256)

\`\`\`
${checksums}
\`\`\`

### Verify

- \`sha256sum -c SHA256SUMS\` in the directory with the downloaded archives.
- \`gh attestation verify <archive.zip> -R ${repository}\` to check the build provenance.
- Rebuild from the tag and compare the checksums: see [docs/verifying-releases.md](${server}/${repository}/blob/${tag}/docs/verifying-releases.md).

### Audit

The compiled output is published as the tag \`${tag}-dist\` (all browser builds in one tag, chained to the previous release for diffing).
`);
