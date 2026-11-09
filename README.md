# @side6/bandai-tcg-api-importer

Downloads the signed-in user's Bandai TCG+ my-events, event details and match
histories into a local, versioned directory. Each run writes a unique
`generations/<generation>/` tree and republishes `manifest.json` atomically, so
an interrupted download never mixes raw files across runs. The
browser-compatible core takes injected `fetch` and storage; the Node CLI is a
thin filesystem adapter.

```sh
cd apps/bandai-tcg-api-importer
BANDAI_TCG_X_AUTHENTICATION='<token>' pnpm download --out /tmp/bandai-history
```

Contract, flags, output layout and report semantics:
[docs/bandai-history.md](../../docs/bandai-history.md).

Generated client types:

```sh
pnpm generate-types
```

Tests use local anonymized fixtures and mocked responses only; they never make a
live Bandai API request.
