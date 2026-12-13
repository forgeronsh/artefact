# @artefact/contract

The one contract of artefact, shared by the Worker, the page runtime, the MCP server, the hub and
the CLI. It depends on `zod` only, runs anywhere (no DOM, no `node:*`, no workerd) and is fully
tested with `moon run :test`.

| File | What it holds |
| --- | --- |
| `path.ts` | The path grammar of `db`: segments, parity, limits |
| `rules.ts` | Access rules: levels, `{self}`, `data/users`, validation |
| `query.ts` | Filters, matching, order, `startAfter`, one implementation for the store and the page |
| `document.ts` | Body limits and the field operators (`__inc__`, `__delete__`, ...) |
| `manifest.ts` | The `artefact.json` schema and `parseManifest` |
| `wire.ts` | The WebSocket messages of `realtime.md` |
| `errors.ts` | Error codes and the error-as-a-value shape of store RPC |
| `kind.ts` | The kind interface (core half) and the kind registry |

Specs: [`docs/sdk.md`](../../docs/sdk.md), [`docs/data-model.md`](../../docs/data-model.md), [`docs/realtime.md`](../../docs/realtime.md), [`docs/decisions/DEC-0009-kinds-are-plugins.md`](../../docs/decisions/DEC-0009-kinds-are-plugins.md).
