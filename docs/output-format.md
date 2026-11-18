# Output format (cross-repo contract)

This is the contract between the downloader (this repo, CLI and browser extension) and
the Go reader in side-6 (`apps/go-backend/parser/bandaihistory`).

```
<out>/
  manifest.json
  generations/<generation>/
    raw/
      my-events/game-<id>/page-<n>.json
      my-event-details/<eventID>.json
      event-history/<eventID>.json
```

Every response body is stored in full and byte-for-byte as received. Each run
gets a fresh `<generation>` directory, so a new download never overwrites the
raw files an older manifest still points at. Every file is written to a
unique temporary file and renamed into place. `manifest.json` is the only
pointer into a generation: it is written first as an explicitly incomplete
manifest (before the first request), republished atomically as artifacts
arrive, and written a final time at the end. An interrupted run therefore
leaves an incomplete manifest, never an old complete manifest mixed with new
raw files.

Events are deduplicated by ID across game lists, so a single run has no
duplicate matches. Older generations may remain on disk; they are unreferenced
by the current manifest and are not read. `manifest.json` (schema version 2)
records the generation, source base URL, the three endpoint paths, the generated
TypeScript spec hash, the effective download configuration, each raw
page/event path, completeness flags, and failures. It contains no credentials.
`complete` is false when any list/detail/history request failed, a required
success/event/rounds field was missing or malformed, or a manifest entry is
marked incomplete. The CLI exits `1` for an incomplete run even though it still
writes the artifacts it has.

The parser treats the manifest as the authority, not the filesystem: it never
reads a detail or history artifact whose manifest entry is marked
`detailComplete: false` or `historyComplete: false`, even when a stale file
exists at that path.
