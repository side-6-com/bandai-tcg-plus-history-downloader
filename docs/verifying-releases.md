# Verifying releases

Every release can be checked without trusting the project or the people
building it. This page describes what is published and how to check it.

## What a release contains

Each tag `vX.Y.Z` creates a GitHub Release with:

- one ZIP per browser: `bandai-tcg-history-<browser>-<version>-<commit>.zip`
- `SHA256SUMS` with the SHA-256 of every archive
- a build provenance attestation, signed by GitHub Actions with a short-lived
  Sigstore certificate

The commit in the file names is the 64-character Git SHA-256 of the tagged
commit (this repository uses Git's SHA-256 object format).

## 1. Check the SHA-256 of the archives

Download the archives and `SHA256SUMS` into one directory, then:

```sh
sha256sum -c SHA256SUMS
```

`--ignore-missing` checks only the archives you actually downloaded.

## 2. Check the build provenance

The attestation binds each archive's SHA-256 to this repository, the workflow,
and the commit that produced it:

```sh
gh attestation verify bandai-tcg-history-firefox-0.11.0-<commit>.zip \
  -R side-6-com/bandai-tcg-plus-history-downloader
```

This needs the [GitHub CLI](https://cli.github.com). It prints the workflow,
repository, commit and certificate details behind the archive. A tampered
archive, or one built anywhere else, fails verification.

## 3. Read the compiled output

The [`audit/dist`](https://github.com/side-6-com/bandai-tcg-plus-history-downloader/tree/audit/dist)
branch is written by CI, one commit per release, tagged `vX.Y.Z-dist`. It holds
the unpacked extension exactly as it was zipped: one readable `.js` file per
TypeScript module (comments preserved), with third-party libraries bundled
separately under `vendor/`. Diff two releases to see exactly what changed in
the shipped code:

```sh
git clone https://github.com/side-6-com/bandai-tcg-plus-history-downloader
cd bandai-tcg-plus-history-downloader
git diff v0.10.0-dist v0.11.0-dist
```

## 4. Rebuild it yourself

ZIP timestamps are pinned to the commit date and the build runs in UTC, so a
clean checkout rebuilds byte-for-byte identical archives:

```sh
git clone https://github.com/side-6-com/bandai-tcg-plus-history-downloader
cd bandai-tcg-plus-history-downloader
git checkout v0.11.0
pnpm install --frozen-lockfile   # Node.js 26, pnpm 12.18.0 (packageManager)
pnpm build:extension
sha256sum -c /path/to/downloaded/SHA256SUMS
```

## What this proves, and what it does not

- It proves that a published archive is exactly the output of the public
  workflow, from the tagged source, and that nobody swapped the file since.
- It does not prove the code is harmless. Read the source (or the audit
  branch) and the permissions the extension asks for; `docs/store-justification.md`
  explains every one of them, and the extension only talks to Bandai TCG+ and,
  with explicit consent, side-6.
- Store-distributed versions are signed by the browser vendor. The ZIP files
  here are unsigned, so installing them permanently may require developer
  mode.
