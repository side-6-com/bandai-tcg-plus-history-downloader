# Development

```sh
pnpm install
pnpm tsc && pnpm lint && pnpm test
pnpm build:extension   # dist/{chrome,firefox,edge,opera,safari}/ and web-artifacts/*.zip
UPLOAD_ENV=staging pnpm build:extension   # the same, pinned to upload-staging.side-6.com
pnpm lint:extension    # Firefox manifest and package checks
pnpm release patch     # bump, tag and push; GitHub Actions publishes the release
```

## Layout

The browser-compatible core in `src/core/` takes an injected `fetch` and a
storage interface. The extension is a thin adapter over it, and
`src/node/storage.ts` is the filesystem adapter used by Node-side tests. All
games' events are downloaded (no `game_title_id` filter).

## API types and fixtures

Client types are generated from the sibling `../bandai-tcg-go` checkout with
`pnpm generate-types` (`scripts/generate-api-types.mjs` also takes
`--input <path>`, `--expect-hash <sha256>` and `--check`).

Tests use local fixtures and never call Bandai. Fixtures and the generated spec
are synthetic: the generator strips captured examples, and
`test/fixtures-no-real-data.test.ts` fails on real-looking membership numbers,
contact details or example data.

## Builds

Build from a Git checkout with a valid HEAD. `extension/build-info.json`
records the full commit SHA, commit date and tracked working-tree status; the
UI shows the first 12 SHA characters. Archives are named
`bandai-tcg-history-<browser>-<version>-<sha>.zip` (`+dirty` appended when
tracked files changed), with an unversioned
`web-artifacts/bandai-tcg-history-<browser>.zip` symlink to the latest.

Builds are byte-for-byte reproducible from a clean checkout: ZIP timestamps are
pinned to the commit date and the build runs in UTC. Check with
`sha256sum -c SHA256SUMS` in `web-artifacts/`. See
[verifying-releases.md](verifying-releases.md).

`dist/<browser>/` stays readable: one `.js` file per TypeScript module
(comments kept, mirroring `src/`), the two third-party libraries under
`vendor/`, and UI strings as JSON fetched at runtime.

## Translations

Supported: English, `zh-TW`, `zh-CN`, `ja`, `ms`, `es`, `pt-BR` (other
Portuguese maps to `pt-BR`); anything else falls back to English. Non-English
strings are drafts pending native-speaker review.

- UI strings: `src/extension/i18n/locales/<locale>.json` — flat `key: text`
  with `{name}` placeholders. English is the reference; a test fails on
  mismatched keys or placeholders. Loaded at runtime by
  `src/extension/i18n/page.ts`.
- Name, description, toolbar title: `src/extension/_locales/<locale>/messages.json`.
- New language: add both files and register it in
  `src/extension/i18n/index.ts` (`LOCALES`, `resolveLocale`).
