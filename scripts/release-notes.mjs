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

console.log(`## ${tag}

Built by GitHub Actions from commit [\`${sha.slice(0, 12)}\`](${server}/${repository}/commit/${sha}) ([workflow run](${server}/${repository}/actions/runs/${runId})).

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
