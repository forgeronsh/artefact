# Spike S1: the same page on two runtimes

Question: can one HTML page, written only against Claude's artifact page contract, run unchanged both as a real Claude artifact and on our own engine (a Worker plus one Durable Object per artefact)?

Answer: yes, for this page. The bytes of `index.html` are identical on both sides; our engine only adds one `<script>` tag in front of the page's own scripts. All 12 checks pass on our side. The Claude side was published, declared, written and read through the real artifact tools, and looked at in the real viewer.

Task: [`TASK.md`](TASK.md) (a shared grocery list for a couple, live sync, "Idées de repas" through the model).

## What was built

| Path | What |
| --- | --- |
| `index.html` | The app, written once. Uses only `window.claude.use('db')` and `use('sample')`, `db.collection('items').onSnapshot`, `snap.docs`, `d.id`, `d.data()`, `db.doc('items/'+id).set/update/delete`, `sample(prompt, {onText})`. Handles `null` for either capability, a 10 s loading timer, never seeds data |
| `engine/src/store.ts` | `ArtefactStore` Durable Object (SQLite, `new_sqlite_classes`): `documents` (path, collection, doc_id, data JSON, version, created/updated at, updated_by), `tombstones`, `changes` (the seq), `subscriptions` (survive hibernation), `files` (draft and live stages), `meta`. WebSockets with the Hibernation API (`ctx.acceptWebSocket`, attachment holds only conn id and principal, `ping`/`pong` auto-response). One write path for pages and the agent API |
| `engine/src/index.ts` | Hono Worker: `PUT /api/artefacts/:id/files/*`, `POST /api/artefacts/:id/publish`, `POST /api/artefacts/:id/capabilities` (stands in for `declare_capabilities`), `POST /api/artefacts/:id/data` (ops with `ifVersion`, required on existing docs, like `db_write`), `GET /api/artefacts/:id/data?path=`, `GET /a/:id/` (serves the live `index.html` with the runtime injected right after `<head>`), `/a/:id/_artefact/{runtime.js,caps,ws,sample}` |
| `engine/src/runtime.client.js` | The in-page runtime: `window.artefact.use(name)` and the alias `window.claude`. `db` (doc, collection, get, set, update, delete, add, onSnapshot with `exists`, `data()`, `docs`, `id`, `version`, `docChanges()`) over one WebSocket with reconnect; `sample` over a streamed `fetch` |
| `e2e.py` | The Playwright check on our side (uploads, publishes, declares, then drives two phone-sized pages and the HTTP API) |
| `*.webp` | Screenshots: `ours-phone-a.webp`, `ours-phone-b.webp` (our engine), `claude-viewer.webp`, `claude-viewer-consent.webp` (the real artifact viewer, run locally) |

Files are kept in the Durable Object's SQLite (`files` table, draft then live on publish), not R2: enough for a spike, and it removes a binding.

**`sample` on our side is a STUB.** With no `ANTHROPIC_API_KEY` the Worker streams a fixed, deterministic answer built from the item names, prefixed `[stub, aucun modèle]`, with header `x-artefact-model: stub`. No model runs. With a key set, the route answers 501: the real provider is not wired in this spike.

## How to run

```sh
cd spikes/s1-same-page-two-runtimes/engine
bun install                                     # pinned: hono 4.13.16, wrangler 4.160.0, workers-types 5.20261110.1
./node_modules/.bin/wrangler dev --port 8787 --ip 127.0.0.1   # local only; never deploy
# in another shell
cd spikes/s1-same-page-two-runtimes
NO_PROXY=127.0.0.1,localhost python3 e2e.py     # uploads index.html, publishes, declares, runs the checks
# then open http://127.0.0.1:8787/a/s1/ in two browsers
```

## Results

### Our engine (wrangler dev, local, Chromium 158, two phone-sized contexts)

| Check | Result | Measured |
| --- | --- | --- |
| Served page = uploaded bytes + one injected `<script>` | pass | byte compare |
| Both pages connect; `use('db')` and `use('sample')` resolve | pass | |
| Add in A appears in B | pass | 59 to 82 ms (4 items) |
| Tick in A shows ticked in B | pass | 52 ms |
| Agent write through `POST /data` appears in A and B | pass | 31 ms, HTTP call included |
| Agent write without `ifVersion` on an existing doc is refused | pass | 409 `conflict` |
| Agent `merge` with `ifVersion` lands live | pass | |
| Delete in B disappears from A | pass | 59 ms |
| "Idées de repas" streams through `onText`, labelled stub | pass | 39 DOM updates for one answer |
| Prompt uses only unticked items | pass | |
| Reload B: items restored from the store | pass | |
| No console errors | pass | |

Latencies are click-to-visible as seen from Playwright (they include its polling), on localhost. They say nothing about a real network.

### Claude side

| Step | Result |
| --- | --- |
| `guide` (pages), `describe_capabilities` (db, sample) | read |
| Publish (`publish_files` with this exact `index.html`, title "S1 · Liste de courses (Claude)") | ok, slug `b27cd13b-7e08-4ea1-86b7-1ecbd85a57a3`, <https://claude.ai/artifact/P3LveuEFzcQCyuvcJDAAne> |
| `declare_capabilities` `{"db":{"rules":[{"path":"","read":"view","write":"interact"}]},"sample":{}}` | ok, contract 0.2.110, new version `1797177538-a08d` |
| `db_write` two items (`items/seed-tomates`, `items/seed-pates`) | ok, version 1 each |
| `db_query items` and `db_get items/seed-tomates` | both returned, with `version` and `updatedAt` |
| Real viewer, run locally (artifact emulator) with caps db and sample | page starts, no console errors, add and tick work, first `sample` call shows the viewer's consent dialog ("Give this artifact access? Use Claude"), after "Allow" the stand-in streams a canned answer into `#out` |

Not verified on the Claude side: live sync between two real viewers on claude.ai (the emulator's `db` is a local stand-in, empty, not the artifact's real store), and a real model answer. Both need a signed-in browser on claude.ai.

I published with `publish_files` instead of `publish_version`: the server's guide prefers it when the file exists on disk, and it sends the file's bytes unchanged, where `publish_version` would have me retype 8 KB of HTML.

## Differences between Claude's contract and ours

What the page needed and we had to build to match Claude:

| Item | Claude | Ours (spike) |
| --- | --- | --- |
| Global | `window.claude.use` provided by the viewer frame | Injected `<script>` defines `window.artefact` and `window.claude` (same object), before any page script |
| `use()` timing | Resolves later, never in the first run; `null` can take 60 s+ if no viewer answers | Resolves after one `GET _artefact/caps` (a few ms); `null` at once for an undeclared capability |
| Declaration | `declare_capabilities` publishes a new version | Stored in `meta`, no new version: a gap (see recommendations) |
| `<title>` | The server keeps `<title>` in sync with the artifact title, so the stored HTML can be rewritten | Served as uploaded. To keep identical bytes, the HTML's `<title>` was set to the artifact title |
| Snapshot shape | `exists` boolean, frozen `data()`, `docs`, `metadata.fromCache` | Same; plus `version`, `updatedAt` (the planned additions) |
| Agent writes | `db_write` requires `ifVersion` on existing docs, all-or-none | Same on `POST /data` (409 `conflict`), all-or-none in one `transactionSync` |
| Versions after delete | Not observed | Continue from the tombstone (re-creating `agent-oeufs` across runs gave version 8, 11, ...). The first test run hard-coded `ifVersion: 1` and failed for that reason: correct behaviour, worth stating in the agent guide |

What Claude does that we do not (yet):

- **Consent before `sample`.** The viewer asks the person once ("Use Claude, counts toward your usage limits"). We call straight through, as `sdk.md` §8 intends (owner's own key). A page must already cope with a slow or refused first call, which this one does.
- **Rules enforcement and roles.** Claude applies `view`/`interact`/`admin`/`owner` per path; we store the declaration and enforce nothing (one principal, `owner`).
- **Offline cache and `fromCache: true` first snapshots, latency compensation, queries (`where`, `orderBy`, `limit`), resume by `seq`.** The spike resubscribes with a full snapshot on every reconnect and waits for the server echo before rendering (still about 60 ms locally).
- **Pending requests across a socket drop.** Unsent writes are queued, but a write sent just before a drop never settles its promise in the spike.
- **Isolation.** Claude serves the page in a sandboxed frame on its own origin with a CSP. Ours is top-level on the Worker's origin, path mode (`/a/:id/`), no CSP.

## What this teaches for the design docs

1. **Keep the contract exactly as `sdk.md` §16 says: alias `window.claude` to `artefact.use`.** This page needed nothing else, and the spike shows one injected script tag is enough. Put the injection first in `<head>` (we insert right after the opening tag), so pages that call `window.claude` synchronously at parse time also work.
2. **Byte identity is a testable promise: make it a test.** `served = upload + one tag` is a one-line assertion; add it to the Worker's tests. Claude itself does not keep that promise for `<title>`; document that our engine does not rewrite the page.
3. **Streaming `sample` needs `Content-Encoding: identity` (or SSE).** The first run of our stub arrived in one chunk in Chromium while curl saw 37: the local runtime gzipped `text/plain` because the browser sends `Accept-Encoding: gzip`, which buffers the whole stream. Write this into `sdk.md` §8 / `ARCHITECTURE.md` for the sample route, and test it with a browser, not curl.
4. **Declaring a capability should produce a version,** as Claude's `declare_capabilities` does, so "the rules in force are those of the version readers are served" (realtime.md) holds. The spike's side-channel `capabilities` endpoint makes that impossible to reason about.
5. **Subscriptions in a table, not in memory, works and stays simple.** Fan-out reads `subscriptions` by `(kind, target)` and matches sockets by the conn id in their attachment, so it needs no in-memory index and survives hibernation by construction. realtime.md plans an in-memory index rebuilt lazily; start without it and add it only if a measurement asks for it. (Hibernation itself was not forced in this spike: **UNVERIFIED** here.)
6. **Errors over DO RPC lose their fields.** Only an exception's message crosses RPC, so a `code` on a custom error is lost. The spike returns `{ error: { code, message } }` as a value from `apiWrite`/`apiRead`. `ARCHITECTURE.md` should fix this pattern for every store RPC method.
7. **Tombstone versions surprise agents.** A re-created document does not start at version 1. `mcp.md` §4.14 should say so explicitly, and the agent guide should insist on reading the version from the last write result.
8. **The consent prompt is part of the contract's behaviour, even if we skip it.** Pages written for Claude already treat the first `sample` call as slow and possibly refused. Keep `not_granted` and `rate_limited` paths in our mock runtime (`sdk.md` §17) so pages tested against it behave the same on claude.ai.
9. **Next spike candidates:** the same page with `where`/`orderBy` and two-viewer rules on the Claude side (a signed-in browser on claude.ai), and a forced hibernation plus reconnect with `since` on ours.
