# bandai-tcg-api-downloader

Downloads the signed-in player's Bandai TCG+ my-events, event details, match
histories and registered decklists into a local, versioned directory. The
browser-compatible core lives in `src/core/` and takes an injected `fetch` and a
storage interface; the Node CLI (`src/node/`) and the Chrome/Firefox extension
are thin adapters.

- [docs/cli.md](docs/cli.md) — Node CLI, flags and generated API types
- [docs/output-format.md](docs/output-format.md) — output layout and `manifest.json` schema (read by side-6's Go report)

```sh
BANDAI_TCG_X_AUTHENTICATION='<token>' pnpm download --out /tmp/bandai-history
pnpm tsc && pnpm lint && pnpm test
```

The generated client types come from the sibling `../bandai-tcg-go` checkout
(`pnpm generate-types`). Tests use local fixtures and injected responses; they
never make a live Bandai request.

The download is personal data and includes opponents' names and membership
numbers. Do not commit it or share it.
