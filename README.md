# Compiled output for auditing

Every release publishes the unpacked extension as a tag,
`v<version>-dist`, written by CI. Each tag holds all browser builds
(`chrome/`, `firefox/`, `edge/`, `opera/`, `safari/`), `SHA256SUMS`
for the release archives, and `PROVENANCE.md` with the source commit.

The tags are chained, so two releases diff cleanly:

```sh
git diff v0.10.0-dist v0.11.0-dist
```

The first-party JavaScript is one readable file per TypeScript module
(comments preserved); third-party libraries are bundled separately
under `vendor/`. See `docs/verifying-releases.md` in the main
repository for the full verification story.
