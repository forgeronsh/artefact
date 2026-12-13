# Holding artefacts: storage, editing, rendering and isolation

> Status: research note (December 13, 2026). Input for the v1 spike and for amending [`ARCHITECTURE.md`](../ARCHITECTURE.md), [`mcp.md`](../mcp.md), [`data-model.md`](../data-model.md), [`realtime.md`](../realtime.md) and the decisions. Sources are linked inline. Most Cloudflare and MCP pages were read through a fetch tool between December 1 and 13, 2026; a few came from a cached copy with no date. Confidence marks: **[doc]** stated by the vendor's current documentation; **[reported]** third-party write-up, leaked prompt or blog; **[belief]** my knowledge, not re-checked; **UNVERIFIED** to test in the spike.

## Contents

1. [How AI artefact products hold their artefacts](#1-how-ai-artefact-products-hold-their-artefacts)
2. [How an agent should edit an artefact](#2-how-an-agent-should-edit-an-artefact)
3. [Storage format per kind](#3-storage-format-per-kind)
4. [Cloudflare facts, checked](#4-cloudflare-facts-checked)
5. [Sandboxing and security for user and agent HTML](#5-sandboxing-and-security-for-user-and-agent-html)
6. [Recommendations for artefact v1](#6-recommendations-for-artefact-v1)

---

## 1. How AI artefact products hold their artefacts

### 1.1 Summary table

| Product | Unit stored | Versioning | Preview isolation | Data persistence | Agent editing |
| --- | --- | --- | --- | --- | --- |
| Claude artifacts | One HTML (or Markdown) page; typed artifacts (Docs, Sheets, Slides, Whiteboard, Design, Design System, Data) hold content as files or database documents | Immutable versions; republish needs the live version id (`base_version`), stale publish refused | Page served from a sandboxed `*.claudeusercontent.com` origin, strict CSP, six CDN hosts | Per-artifact document store (personal or shared), 100 MB and 25,000 documents; uploads 20 MB each, 1 GB total | Whole-page publish, or exact-match replacements (`edit_version`), or per-document writes with `ifVersion`, or `db_str_replace` in one field |
| ChatGPT canvas | A text or code document in the chat | "Back" button restores earlier versions | Code preview in the chat (React/HTML) | None beyond the chat | Targeted edits when the user selects text, otherwise rewrite |
| ChatGPT apps (Apps SDK) | MCP server plus `ui://` HTML templates | The developer's own | Iframe, MCP Apps bridge | `widgetState` per rendered instance only; real data on the developer's server | Not an artefact editor; tools return structured data the widget renders |
| v0 (Vercel) | A Next.js project | Chat versions | Hosted preview | Integrations (databases are external) | Base model for large changes, a "Quick Edit" model for narrow ones, streaming autofixers |
| Bolt.new (StackBlitz) | A Node project in a WebContainer | Chat snapshots | In-browser WebContainer, needs cross-origin isolation | External (Supabase and others) | Whole-file writes; "WebContainer cannot execute diffs or patches" |
| Lovable | A Vite/React repository, synced to GitHub | Git history, restore | Stateful cloud sandboxes with a dev server | Supabase / Lovable Cloud | `lov-line-replace` (search and replace with line numbers) preferred over `lov-write` (whole file) |
| Val Town | Vals (TypeScript files) in projects | Version control (details not checked) | Deno runtime, each HTTP val on a `*.val.run` URL | SQLite (Turso) and blob storage, scoped to val or account | Townie writes files (method not checked) |
| Replit Agent | A full project in a container | Checkpoints of files, database, agent context and config | Container per project | Dev database, captured in checkpoints; rollback of the database is opt-in | Agent file edits, checkpoint per step |
| Gemini canvas | A single app (HTML/React) in the chat | Chat versions | Not documented in the security page | A Firestore database created for the app, public or private per app | Not documented |
| tldraw (make real, agent kit) | A tldraw store: JSON records with `id` and `typeName` | Snapshots with schema versions and migrations | Generated HTML shown in an iframe shape (make real) | tldraw sync: one room per document, SQLite storage recommended | Structured actions (create, update, delete, align...) streamed as tool calls on a simplified shape format |
| Google Stitch | Screens on an infinite canvas, exported as HTML/CSS (Tailwind) | Not documented | Canvas previews | None (design tool) | Prompt or voice refinements; `DESIGN.md` for design consistency; an MCP tool for external agents |
| Figma Make | A React code project inside Figma | Local commits; two-way GitHub sync via pull requests (May 2026) | Live preview in Figma | Supabase backend (Postgres, secrets, compute) | Point at an element and prompt; model mix (Claude, Gemini) |

### 1.2 Claude artifacts (the reference artefact copies)

- **Origin and sandbox [doc]**: the claude.ai viewer "loads each artifact from a sandboxed `*.claudeusercontent.com` origin", and each artifact is "served under a strict Content Security Policy" that allows Google Fonts and scripts from six CDN hosts (cdnjs, Tailwind, jQuery, unpkg, Plotly, selected jsDelivr paths); any other `fetch`, XHR or WebSocket fails, and connector calls "go through claude.ai, which makes the network call itself" ([Claude Code artifacts docs](https://code.claude.com/docs/en/artifacts.md)). The published file must be HTML or Markdown, UTF-8, and the rendered page at most 16 MiB (same page). The viewer blocks downloads the page starts itself; a `downloads` capability exists instead (same page).
- **Capabilities [doc]**: connectors (MCP) are called per viewer, with the viewer's own account and an approval before the first call; AI calls run on the viewer's plan ([support article](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them)).
- **Persistent storage [doc]**: personal or shared; "an artifact can store up to 100 MB of data and 25,000 documents"; uploads up to 20 MB each (2 MB for SVG), 5,000 files and 1 GB; legacy artifacts kept a 20 MB text store that worked only after publishing ([support article](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them)).
- **Versions and concurrency [doc]**: "If an editor publishes while Claude holds an older copy of the page, Claude Code refuses a publish built on that copy. Claude then merges its changes onto the newer version and publishes again" ([Claude Code artifacts docs](https://code.claude.com/docs/en/artifacts.md)). The artifact MCP tools available in this session say the same in their schemas: `publish_version` takes `base_version` and is "rejected with a conflict" when it is no longer live; `edit_version` applies an ordered list of `{old_text, new_text}` where "each old_text must occur exactly once", and "if any edit cannot be applied, nothing is published"; `db_write` requires `ifVersion` on every op on an existing document, and "the whole call is refused" when stale; `db_str_replace` edits one string field with an exact, unique `old_str`; `create_from_type` creates an artifact from a type (a viewer release plus instructions) that the agent then fills with data files or documents, not hand-written HTML.
- **Types [doc]**: templates include Claude Design (artboards on a canvas), Claude Docs (written through a Docs connector), Sheets, Whiteboards, Data, Design System; a design system syncs from a repository with up to 4,080 files and 256 MiB ([Claude Code artifacts docs](https://code.claude.com/docs/en/artifacts.md)).
- **Comments [doc]**: anchored comment threads, a Commenter role, and "Send to Claude" that routes a thread to the agent session, with a cap of 60 activations per hour from other editors (same page). artefact's `_comments` plus agent inbox matches this shape.

### 1.3 MCP Apps (and MCP-UI)

- **Status [doc]**: MCP Apps is a stable optional extension `io.modelcontextprotocol/ui` (spec dated 2026-01-26). Views are `ui://` resources with MIME type `text/html;profile=mcp-app`; a tool links to its view with `_meta.ui.resourceUri`; the view talks to the host with JSON-RPC over `postMessage` (`ui/initialize`, `tools/call`, `resources/read`, `ui/message`) ([spec](https://raw.githubusercontent.com/modelcontextprotocol/ext-apps/main/specification/2026-01-26/apps.mdx)).
- **Isolation [doc]**: desktop hosts use a sandboxed iframe; web hosts use a double iframe where "the Host and the Sandbox MUST have different origins". CSP is declared by the server in metadata (`connectDomains`, `resourceDomains`, `frameDomains`, `baseUriDomains`), default `connect-src 'none'`, and hosts "MUST NOT allow undeclared domains" (same spec).
- **ChatGPT [doc]**: ChatGPT renders MCP Apps in an iframe through the shared bridge; `window.openai` is now a compatibility layer; `widgetState` "belongs to one rendered UI instance" and must not be used as durable storage ([OpenAI, MCP Apps in ChatGPT](https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt)).
- **Relevance**: MCP Apps is the standard way for artefact to show an artefact *inside* Claude or ChatGPT. Its sandbox model (opaque or separate origin, declared CSP, host-mediated tool calls) is the same family as Claude artifacts and confirms artefact's "capabilities by name, `null` when absent" contract. Cloudflare's Agents docs do not mention MCP Apps support (checked pages: [handler API](https://developers.cloudflare.com/agents/api-reference/mcp-handler-api/), [v0.20.0 changelog](https://developers.cloudflare.com/changelog/post/2026-07-27-agents-sdk-v0.20.0-mcp-sdk-v2/)); serving `ui://` resources is plain MCP resources plus metadata, so it should not need special SDK support (**UNVERIFIED**).

### 1.4 The code-generation products

- **ChatGPT canvas [doc]**: OpenAI "trained the model to perform targeted edits when users explicitly select text through the interface", otherwise it favours rewrites; earlier versions are restored with a back button ([Introducing canvas](https://openai.com/index/introducing-canvas/)).
- **v0 [doc]**: "For new generations or large-scale changes, our base model handles the generation task", while narrow requests go to a "Quick Edit model"; an AutoFix model repairs output while it streams, then a final pass and a linter run ([v0 composite model family](https://vercel.com/blog/v0-composite-model-family)). v0 also rewrites the stream with find-and-replace so "the user never sees an intermediate incorrect state" ([How we made v0 an effective coding agent](https://vercel.com/blog/how-we-made-v0-an-effective-coding-agent)).
- **Bolt [reported]**: files live in a Rust/WASM virtual file system in a `SharedArrayBuffer`; a service worker maps virtual localhost ports to workers ([PostHog on Bolt](https://posthog.com/newsletter/inside-bolt-dot-new.md)). Its open-source prompt says "Never use diffs or partial updates" and "WebContainer cannot execute diffs or patches" ([Bolt prompt mirror](https://www.mintlify.com/x1xhlol/system-prompts-and-models-of-ai-tools/open-source/bolt)). WebContainers need `COOP: same-origin` plus `COEP: require-corp` (or `credentialless`, Chromium only), which breaks OAuth popups and cross-origin resources ([StackBlitz](https://blog.stackblitz.com/posts/cross-browser-with-coop-coep/)).
- **Lovable [reported]**: a late-2024 flow wrapped whole-file changes in `<lov-write>` tags parsed after the agent finished; sandboxes keep the dev server and checkpoint memory, CPU and disk ([Lovable blog](https://lovable.dev/blog/how-we-built-lovable-and-why-we-keep-rebuilding-it)). Its current leaked prompt says "Use search-replace tool over write tool" ([prompt mirror](https://www.mintlify.com/x1xhlol/system-prompts-and-models-of-ai-tools/commercial/lovable)).
- **Replit [doc]**: checkpoints capture "Project files", "Database contents", agent context and configuration; rolling back the database is an extra option, off by default ([Replit docs](https://docs.replit.com/references/version-control/checkpoints-and-rollbacks.md)). Lesson for artefact: code versions and data versions are different axes; a code rollback must not silently rewind data (artefact already keeps data unversioned by publish).
- **Val Town [doc]**: Deno runtime, HTTP endpoints at `*.val.run`, SQLite on Turso and blob storage, val-scoped or account-global ([Val Town docs](https://docs.val.town/llms-full.txt)). One origin per val is the same choice as DEC-0002.
- **Gemini canvas [doc]**: "Gemini Apps creates a Firestore database instance for you"; data is shared by everyone with the public link when the app shares data, otherwise private per user ([Google](https://support.google.com/gemini/answer/16419134?hl=en-GB)). Same personal/shared split as Claude's storage.
- **tldraw [doc]**: the agent starter kit edits the canvas through typed actions (one per change type), applied in the browser as they stream; the model sees a simplified shape format, full detail only for focused shapes ([agent starter kit](https://tldraw.dev/starter-kits/agent)). The store is records `{id, typeName}` with `document`, `session` and `presence` scopes, schema-versioned snapshots and migrations ([store docs](https://tldraw.dev/sdk-features/store)). tldraw sync is "server-authoritative, push/pull/rebase", one room per document, with SQLite storage recommended and a Cloudflare template ([analysis](https://grida.co/docs/wg/research/crdt/tldraw), [template](https://github.com/tldraw/tldraw-sync-cloudflare)). The tldraw SDK needs a licence key in production [belief]; artefact uses its own `@forgeron/draw`, so this is a reference, not a dependency.
- **Google Stitch [reported]**: infinite canvas, up to five screens per generation, HTML/CSS with Tailwind, a `DESIGN.md` file for consistency, an MCP tool for external agents ([SiliconANGLE, March 2026](https://siliconangle.com/2026/03/19/google-upgrades-stitch-ai-interface-development-tool/)). `DESIGN.md` is the same idea as artefact's `instructions.md` and design-system pin.
- **Figma Make [reported]**: Git import, changes accumulated as local commits and pushed as pull requests, Supabase for backend, point-and-prompt editing ([VentureBeat, May 28 2026](https://venturebeat.com/ai/are-designers-the-new-swes-figma-makes-new-two-way-github-integration-turns-designs-into-live-production-code-with-built-in-governance/)).

### 1.5 What the field converged on

1. **Separate origin per untrusted page**, with a strict CSP and host-mediated network access (Claude, MCP Apps, ChatGPT). artefact's real origin per artefact is the same boundary with persistence added.
2. **Code versions are immutable snapshots; data is live and not versioned with code** (Claude artifacts, Replit's opt-in database rollback). artefact already does this.
3. **Edits are mostly exact-match search and replace, with whole-file writes for new or small files** (Claude, Lovable, Aider's `diff`); Bolt is the outlier and pays for it in tokens.
4. **Optimistic concurrency against a version token, refuse on stale, let the agent re-read and merge** (Claude `base_version` and `ifVersion`).
5. **Structured, typed ops for canvases** (tldraw agent actions, Figma per-property last-writer-wins), not text diffs over JSON.

---

## 2. How an agent should edit an artefact

### 2.1 Edit formats compared

| Format | Reliability for an LLM | Cost | Concurrency fit | Use in artefact |
| --- | --- | --- | --- | --- |
| Whole-file write | Highest per call for small files; models drop content ("lazy coding") in long files | Output tokens grow with file size | Needs a precondition (rev or hash) or it clobbers | `replace` op, for new files and files under a few hundred lines |
| Exact-match `str_replace` (unique `old`) | High; failure is explicit and recoverable ("No match found", multiple matches) ([Anthropic text editor tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/text-editor-tool.md)) | Small | Can be re-applied on a newer base if each `old` is still unique (auto-rebase) | `patch` op; default for edits to existing files |
| Line-numbered replace | Fragile when the file changed since the read | Small | Poor: line numbers shift | Not recommended |
| Unified diff / V4A patch | Good with models trained on it (OpenAI `apply_patch`, failures returned as "Invalid Context") ([OpenAI](https://developers.openai.com/api/docs/guides/tools-apply-patch.md)); Aider used udiff to curb lazy GPT-4 Turbo output ([Aider](https://aider.chat/docs/more/edit-formats.html)) | Small | Context-anchored, rebasable | Optional alias later for OpenAI-trained clients; not needed in v1 |
| JSON Patch (RFC 6902) | Weak: array indices and pointer paths go stale; no intent | Small | Poor without per-record versions | Avoid as the agent surface |
| Structured ops on ids (`slide_set`, `board_apply`, `data_write`) | High: the schema validates, ids are stable | Small | Per-record `ifVersion` or per-field merge | Default for `records` kinds |
| CRDT ops (Yjs updates) | Not writable by an LLM | n/a | Merge always | Never exposed; agents send block ops the server turns into Yjs transactions (already DEC-0007) |

### 2.2 Idempotency and optimistic concurrency

- artefact's conventions already match the strongest references: `ifVersion` per document, `baseRev` for the draft, `expectLive` for the live pointer, `idempotencyKey` for 24 hours, all-or-nothing calls ([`mcp.md`](../mcp.md) §3). Keep them.
- **Gap 1, false conflicts on the draft.** One `baseRev` for the whole draft means two agents (or an agent and a person) touching different files conflict. Claude handles this by refusing and having the agent merge ([docs](https://code.claude.com/docs/en/artifacts.md)), which costs a re-read of every file. Better: let `patch` ops **auto-rebase**. When `baseRev` is stale, the store re-applies the edits on the current draft if every touched file is unchanged since `baseRev`, or if every `old` still matches exactly once; it returns `rebased: true` and the new `draftRev`. `replace` and `delete` keep the strict check, or take an optional per-file `ifSha`.
- **Gap 2, the draft lives in D1.** D1 has no interactive transactions (DEC-0001 notes it), so `baseRev` compare-and-swap plus file-map rewrite is a guarded batch. Putting the draft's file map and `draftRev` in the artefact's `ArtefactStore` makes the check one `transactionSync`, lets the store broadcast "draft changed by X" to open previews over the existing socket, and records the change in the same feed. Published versions stay in D1 (immutable, read on every page load, cached).
- **Gap 3, idempotency key scope.** Keys should be scoped per (principal, tool, artefact), so two agents choosing the same key cannot replay each other's results [belief: common practice].

### 2.3 Keeping an agent from clobbering a person editing live

| Model | Risk | Mechanism |
| --- | --- | --- |
| `files` (app source) | v1 has no human source editor, so the risk is agent against agent | `baseRev` + auto-rebase (above); presence "Claude is editing `index.html`" emitted by the Worker on each write (concept §10 already) |
| `files`, later with a hub code view | A person typing while an agent patches | Treat the human editor as another writer of the same draft with the same ops; or give each human session a lease on a file (`acquire`) shown in presence; never write a whole file over a file whose `sha` changed |
| `records` | Page writes are last-writer-wins and can overwrite an agent's fresher value, and vice versa; the store only logs it | Agents: `ifVersion` (kept). Pages: default to field-level `merge` instead of `set` in kind viewers, so only touched fields are written; surface "changed by Claude while you edited" from the logged conflict |
| `text` | Agent ops land in a paragraph someone is typing in | CRDT merge handles bytes; intent needs: ops addressed by block id plus a quoted anchor (like `str_replace`), refused if the quote no longer matches; a per-artefact policy "agents suggest only"; awareness shows the agent's block |
| Any | An agent loops and rewrites a lot | Rate limits (exist), approvals over thresholds (concept §10), every change attributed and revertible |

### 2.4 What to take from Claude's own artifact tools

| Claude tool behaviour | artefact equivalent | Status |
| --- | --- | --- |
| `create_from_type`: a type ships a viewer and instructions; the agent fills data files or documents | `artefact_create { kind, template }`; kinds ship viewers (DEC-0009) | Designed; make kind instructions reachable through `guide` |
| `edit_version`: ordered exact-match replacements, each unique, all or nothing, against `base_version` | `files_write` `patch` op | Designed; add auto-rebase |
| `publish_version` with `base_version`; conflict names the live version | `artefact_publish` with `expectLive`, `baseRev` | Designed |
| `db_write` with `ifVersion` on every existing doc; refusal names one op | `data_write` | Designed identically |
| `db_str_replace`: replace text inside one string field without sending the field | none | **Add `data_str_replace`**: slides store HTML in a field, dashboards store specs; agents will need it |
| `publish_files` from disk, patch mode, `remove` list | `files_write` ops; large binaries by HTTP `PUT` | Fine |
| Read results wrapped as untrusted, with authorship notices | "Untrusted content" convention in `mcp.md` §3 | Designed; add authorship (who wrote it) |

---

## 3. Storage format per kind

### 3.1 HTML and other source files (`files` model)

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| R2, content-addressed `files/<sha256>`, file maps in D1 (current design) | Dedup across versions and drafts; immutable caching; no size pressure on SQLite; R2 objects up to ~5 TiB, 5 GiB single upload, 8 KiB metadata ([R2 limits](https://developers.cloudflare.com/r2/platform/limits/)) | One R2 GET per uncached file; a garbage collector; R2 allows 1 write per second to the same key ([R2 limits](https://developers.cloudflare.com/r2/platform/limits/)), harmless with content keys if the writer skips existing keys | Keep for published versions and for blobs |
| Inline in the `ArtefactStore` SQLite | Draft write and `draftRev` in one transaction; no R2 round trip for small edits; draft changes fan out on the same socket | Rows are capped (8 MB per row or string in DO SQLite, [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/)); data and source share the 10 GB object | Use for the **draft only**: file map plus small text files inline (say under 256 KiB), larger ones as R2 hashes |
| D1 rows | SQL across artefacts | 2 MB per row, 10 GB per database ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/)); every app's source in one database | Only maps and metadata |

Publish then copies the draft map into an immutable D1 `versions` row and makes sure every blob is in R2.

### 3.2 Records (`records` model)

The current design (one JSON body per document, per-document `version`, change feed with `seq`) matches Claude's `db` and tldraw's store (records keyed by typed id, a monotonic document clock, tombstones). Notes:

- Keep the 256 KiB body cap. The platform allows 8 MB per row now ([DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/); `data-model.md` believed 2 MB), but WebSocket fan-out and agent context both suffer from large records.
- **Per-field last-writer-wins** is what Figma does: "the latest value that any client has sent for a given property on a given object", with ordering by fractional indices ([Evan Wallace](https://madebyevan.com/figma/how-figmas-multiplayer-technology-works/)). Excalidraw keeps the higher element `version`, ties broken by the lower random `versionNonce` ([Excalidraw](https://plus.excalidraw.com/blog/building-excalidraw-p2p-collaboration-feature)). artefact's `merge` op plus per-record `version` gives the Figma behaviour for page writes; order keys should be fractional strings in every ordered kind (slides, boards, rows).
- tldraw separates `document`, `session` and `presence` scopes ([store](https://tldraw.dev/sdk-features/store)). artefact maps them to records, per-principal records under `data/users/{self}`, and `room` presence. Worth naming in the kind contract.

### 3.3 Rich text (`text` model)

| Option | Licence | Cloudflare fit | Notes |
| --- | --- | --- | --- |
| Yjs, own persistence in `ArtefactStore` | MIT [belief] | Native: append updates to a table, compact into a snapshot, checkpoints to R2 | The plan in DEC-0007. Snapshots over 8 MB must be chunked across rows |
| `y-durableobjects` | believed MIT, not stated on npm | Hono 4.3+ peer dependency; "WebSocket connections must be handled via fetch due to the current limitations of JS RPC" ([npm](https://www.npmjs.com/package/y-durableobjects)); hibernation and compaction not documented | Read for ideas; do not depend on it |
| `y-partyserver` (Cloudflare `partykit` repo) | ISC ([repo](https://github.com/cloudflare/partykit)) | Built for Durable Objects; maintained under the `cloudflare` organisation | Best candidate if artefact does not write its own; check hibernation and SQLite persistence hooks in the spike |
| Hocuspocus 4 (Tiptap) | Open source, licence not named on the release page (MIT [belief]) | v4 (May 8 2026) replaced `ws` with crossws and runs on Cloudflare Workers via `handleConnection()` ([release notes](https://tiptap.dev/blog/release-notes/hocuspocus-4-stable-release)); Durable Object hibernation not mentioned | Heavier than needed; artefact uses `@forgeron/richtext`, not Tiptap |
| Liveblocks | Server packages AGPL v3, clients Apache 2.0; server "compatible with two sync engines, Liveblocks Storage and Yjs" ([Liveblocks](https://liveblocks.io/blog/open-sourcing-the-liveblocks-sync-engine-and-dev-server.md)) | Hosted product; the open server is a dev server, "not every endpoint is implemented yet" | AGPL conflicts with a permissive repo; reference only |
| Automerge 3 | MIT [belief] | 3.0 (July 14 2025) cut memory "by over 10x" ([Automerge](https://automerge.org/blog/automerge-3/)); WASM in workerd **UNVERIFIED** | Not needed: `@forgeron/richtext` is wired to Yjs |
| Loro 1.x | MIT [belief] | Rich text, movable tree, version control, shallow snapshots ([README](https://raw.githubusercontent.com/loro-dev/loro/main/README.md)); WASM size in a Worker **UNVERIFIED** | Interesting for a future history view; not for v3 |

Server-side agent edits (`doc_edit`) need Yjs plus `prosemirror-model` and `y-prosemirror` in workerd. ProseMirror's model has no DOM dependency except its DOM parser and serializer [belief], so applying JSON-level ops should work; this is the v3 spike already listed.

### 3.4 Canvas kinds

- **tldraw format**: store snapshot `{document, session}` with schema versions ([store](https://tldraw.dev/sdk-features/store)). **Excalidraw**: a JSON file with an `elements` array, each element carrying `version` and `versionNonce` ([Excalidraw](https://plus.excalidraw.com/blog/building-excalidraw-p2p-collaboration-feature)).
- artefact's plan (one record per board item, `@forgeron/draw` format, unknown kinds kept) is the tldraw model on artefact's store. Add import and export of Excalidraw JSON and tldraw snapshots as pure functions of the kind's core half; cheap and useful for migration.
- Agent surface: `board_read` should return the tldraw-agent style simplified view (bounds, id, type, text; full props only for a selection), and `board_apply` a list of typed actions ([agent kit](https://tldraw.dev/starter-kits/agent)).

### 3.5 Slides

- HTML fragment per slide record (current plan) is what Claude's Slides type and agents handle best; JSON slide models (PPTX-like shapes) give better PPTX export and worse agent output. Keep HTML, with a theme record pointing at a design system; accept lossy PPTX (images or best-effort text).
- `slide_set` replaces one slide's HTML; with `data_str_replace` an agent can fix a word without resending the slide.

### 3.6 Sheets and formula engines

| Library | Licence | Notes |
| --- | --- | --- |
| HyperFormula | "GPLv3 and proprietary" ([README](https://raw.githubusercontent.com/handsontable/hyperformula/master/README.md)) | Refused by the dependency rules, as `concept.md` says |
| Univer | Apache-2.0; open source includes the formula engine and a Node headless runtime; **collaboration, import/export and printing are Pro** ([repo](https://github.com/dream-num/univer)) | Usable grid plus engine; collaboration would be artefact's records layer, not Univer Pro. Bundle size in a Worker **UNVERIFIED** |
| Fortune-sheet | MIT; emits an array of `Op` per user change "useful for database modification and syncing"; formulas via a fork of handsontable/formula-parser; "input data structure and APIs may change" before 1.0 ([repo mirror](https://github.com/ZhengIce/fortune-sheet)) | Its ops map well onto per-row records; maturity risk |
| formula.js (`@formulajs/formulajs`) | MIT [belief, re-check] | Functions only; artefact writes the dependency graph |

Given Univer's open-source engine, the `sheet` kind is less blocked than `concept.md` says; the remaining work is collaboration and recalculation placement (in the viewer, or headless in a Worker).

---

## 4. Cloudflare facts, checked

### 4.1 Durable Objects (SQLite) and WebSockets

| Fact | Value | Source | Doc that assumed it |
| --- | --- | --- | --- |
| SQLite storage per object | 10 GB (Paid); a footnote on the same page still says 1 GB on Free | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) (updated Nov 13 2026) | `data-model.md` believed 10 GB: confirmed |
| Storage per account | Unlimited on Paid, 5 GB on Free | same | |
| Max row, string or BLOB | 8 MB | same | `data-model.md` believed 2 MB: now 8 MB |
| Columns per table, SQL statement | 100; 100 KB | same | |
| WebSocket message size | 32 MiB, received messages | same | `DEC-0004` believed 1 MiB: larger; outgoing limit not stated, keep chunking |
| CPU per request | 30 s default, configurable to 5 min | same | confirmed |
| Hibernatable sockets per object | 32,768 | [DO state API](https://developers.cloudflare.com/durable-objects/api/state/) | confirmed |
| Tags | at most 10 per socket, 256 characters each, given only at `acceptWebSocket` | same | `realtime.md` worry holds: track room joins in the attachment or table |
| `serializeAttachment` | 16,384 bytes | [WebSockets best practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) | `realtime.md` believed 2 KB: 16 KiB |
| Auto-response | request and response at most 2,048 characters each; not charged | [state API](https://developers.cloudflare.com/durable-objects/api/state/), [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) | confirmed |
| Billing | Incoming messages 20:1, outgoing not charged; Paid includes 1 M requests and 400,000 GB-s; SQLite rows written 50 M included, rows read 25 billion, 5 GB-month; storage billing since January 7 2026 | [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) | confirmed; count rows written per write op in the store design (indexes multiply writes) |
| Free plan | SQLite-backed objects only; 100,000 requests and 100,000 rows written per day | same | Free is possible but tight |

### 4.2 Workers for Platforms, Dynamic Workers, one Worker

- **Workers for Platforms** runs "untrusted code from your customers or AI" in isolated user Workers behind a dispatch Worker ([docs](https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/)). artefact has no server code per artefact in v1, so it is not needed; it would also add a paid product to a one-owner deploy.
- **Dynamic Workers** (Worker Loader) are in open beta for Workers Paid since March 24 2026, with 1,000 dynamic Workers per month included and per-day charges announced but "not yet active" ([changelog](https://developers.cloudflare.com/changelog/post/2026-03-24-dynamic-workers-open-beta)). **Durable Object Facets** (April 13 2026, beta) let a supervisor Durable Object load AI-written code as a facet with its own SQLite database that "can't read the supervisor's database" ([blog](https://blog.cloudflare.com/durable-object-facets-dynamic-workers)). This is the realistic path for server-side app code and third-party kinds later (`concept.md` §15, ARCHITECTURE open question): `ArtefactStore` as supervisor, app code as a facet. Not v1.
- **One Worker** stays right for v1.

### 4.3 MCP on Cloudflare (changed since the design docs)

- **The MCP spec 2026-07-28 made the protocol stateless**: the initialize handshake, `Mcp-Session-Id` and protocol sessions are removed from the core path; requests carry `Mcp-Method` and `Mcp-Name` headers; Dynamic Client Registration is **deprecated** (removal after summer 2027) in favour of pre-registered clients and Client ID Metadata Documents (CIMD); MCP Apps is an extension ([Cloudflare, Aug 6 2026](https://blog.cloudflare.com/mcp-v2/)).
- **Agents SDK v0.20.0**: `McpAgent` "is deprecated and feature-frozen"; `createMcpHandler` takes a factory returning a server from `@modelcontextprotocol/server` and creates "an isolated server for each request" ([changelog](https://developers.cloudflare.com/changelog/post/2026-07-27-agents-sdk-v0.20.0-mcp-sdk-v2/)); the official TypeScript SDK now includes `createMcpHandler` ([blog](https://blog.cloudflare.com/mcp-v2/)).
- **workers-oauth-provider 1.x** (October 2026): `OAuthResourceServer` publishes RFC 9728 protected-resource metadata, rejects tokens issued for other resources, supports CIMD with `clientIdMetadataDocumentEnabled: true`, still accepts DCR clients; most 0.x users only add `resourceMetadata: { resource }` ([changelog](https://developers.cloudflare.com/changelog/post/2026-10-01-workers-oauth-provider-1x/)). The handler docs warn that `requiredScopes` is "advertised, not enforced", so scopes must be checked in artefact's code ([handler API](https://developers.cloudflare.com/agents/api-reference/mcp-handler-api/)). KV is still used by the provider (it mentions KV cleanup).
- Consequences for the docs: `mcp.md` §1 (transport with `Mcp-Session-Id` after `initialize`), §2 (`/oauth/register` as the registration path), open question 1 (`McpAgent` or stateless), `ARCHITECTURE.md` (library choice **UNVERIFIED**) and `concept.md` §10 (agent sessions keyed by MCP session id) are out of date. See §6.

### 4.4 Domains and certificates

- Universal SSL covers "the root domain ... and first-level subdomains"; deeper names need Advanced Certificate Manager (Total TLS or advanced certificates) or an uploaded certificate ([limitations](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations)). **Confirms** the `ARCHITECTURE.md` recommendation: base domain at a zone apex, every artefact host one label deep.
- Route patterns starting with `*.` match all subhosts, not the apex; every hostname needs a proxied DNS record ([routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)). Wildcard DNS records can be created and proxied on all plans ([wildcard DNS](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/)). Workers Custom Domains "do not support wildcard DNS records" ([custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). So: a `*.<base>/*` route plus a proxied `*` record, as designed. That a proxied wildcard record satisfies the route requirement for arbitrary labels is the documented pattern but is not stated on the routes page (**UNVERIFIED**, quick spike).
- Per-artefact custom domains (`site` kind) need Cloudflare for SaaS custom hostnames or one Custom Domain per site [belief]; check in v2.

### 4.5 Other products

| Product | Fact | Source |
| --- | --- | --- |
| Browser Rendering | Paid: 200 concurrent browsers per account, 3 new per second, 60 s idle timeout, Quick Actions 30 requests per second; Free: 10 minutes per day. The docs now also call it "Browser Run" | [limits](https://developers.cloudflare.com/browser-rendering/platform/limits/) |
| R2 | 5 GiB single upload, ~5 TiB per object, 8 KiB metadata, 1 write per second per key | [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) |
| D1 | 10 GB per database (Paid), 2 MB per row, 1,000 queries per invocation, Time Travel 30 days | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 FTS5 | Supported, including `fts5vocab` | [D1 SQL statements](https://developers.cloudflare.com/d1/sql-api/sql-statements/) |
| Containers | Not needed: no server builds (buildless apps), Office conversion could use one later (**uncertain**) | not researched further |

---

## 5. Sandboxing and security for user and agent HTML

### 5.1 Origins

- **Keep one origin per artefact (DEC-0002).** It is the same boundary Claude (`*.claudeusercontent.com`) and MCP Apps ("Host and Sandbox MUST have different origins") use. artefact's addition, a real non-opaque origin, is what makes IndexedDB, service workers and install work.
- **Same-site is the residual risk.** All artefacts share the registrable domain with the hub, so `SameSite` cookies do not separate them, and a cookie set by one artefact with `Domain=<base>` reaches all others and the hub. The design already uses host-only `__Host-` cookies and `Origin` checks. Pages can set such cookies from JavaScript, so the Worker cannot strip them; instead the hub and the Worker must **read only cookies they set, by exact `__Host-` name, and ignore all others** (cookie tossing), and the hub should preferably live on a different registrable domain from artefacts when the owner can (DEC-0002 option D). The Public Suffix List would make each artefact its own site (the `github.io` approach), but inclusion is slow and not meant for one-owner domains [belief]; not practical.
- Send `Cross-Origin-Resource-Policy: same-origin` on `/_artefact/*` responses and `Origin-Agent-Cluster: ?1` on pages [belief: both cheap]. Do **not** send `COEP: require-corp` by default: it breaks CDN scripts and images without CORP headers, as StackBlitz describes ([StackBlitz](https://blog.stackblitz.com/posts/cross-browser-with-coop-coep/)); offer it only through a capability for apps that need `SharedArrayBuffer`.

### 5.2 CSP

- `connect-src 'self'` alone does not stop exfiltration: the current CSP allows `img-src https:`, so any script (or injected markup with an `<img>`) can leak data in a URL. Navigations (`location = ...`, `window.open`) and DNS prefetch are not covered by CSP at all [belief]. Treat CSP as **defence in depth**, and the real data boundary as "what this page can read" (rules and grants).
- Tighten `img-src` to `'self' data: blob:` plus granted hosts, with an `images` setting in `artefact.json` for apps that show remote images. Claude's artifact CSP is similar in spirit: everything outside its allowlist fails ([docs](https://code.claude.com/docs/en/artifacts.md)).
- `frame-ancestors <base>` blocks embeds between artefacts that DEC-0011 plans. When embeds land, compute `frame-ancestors` from granted embedders, not `*.<base>`, so any artefact cannot frame any other to clickjack it.
- `'unsafe-inline'` is unavoidable for buildless single-file apps. Nonces would require rewriting every inline script at serve time; possible with `HTMLRewriter`, but inline event handlers (`onclick=`) would still need `'unsafe-hashes'`. Not worth it for v1.

### 5.3 Iframe sandbox

- The hub shows artefacts only as iframes of their own origin. Add `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"` where the frame is cross-origin: `allow-scripts` plus `allow-same-origin` is only an escape when the framed content is same-origin with the parent (it can then remove its own sandbox) ([Mozilla discussion](https://discourse.mozilla.org/t/whats-the-point-of-forbidding-a-sandboxed-iframe-with-allow-scripts-and-allow-same-origin/81365)); for a cross-origin artefact frame it still blocks top navigation and plugin-like abuse. Omit `allow-top-navigation`.
- Path mode (opaque origin via `CSP: sandbox` without `allow-same-origin`) is correct as designed.

### 5.4 Service workers

- `pwa.md` says an app cannot ship its own `/sw.js` in v1, but nothing enforces it: any JavaScript file of the app can be registered by app code with scope `/` on its origin. A malicious or broken worker would then **survive a rollback** and intercept every request of that origin, including `/_artefact/*` fetches.
- Enforce: browsers send `Service-Worker: script` on service worker script fetches [belief: in the Service Worker spec]; the Worker answers 403 for any path other than `/_artefact/sw.js` when that header is present. On rollback or on a version that changes the worker, send `Clear-Site-Data: "cache"` on the next `index.html` [belief: supported in Chromium and Firefox, partially in Safari; **UNVERIFIED**] and let the generated worker unregister itself when the served version is unknown.

### 5.5 CDN supply chain

- The allowlist (cdnjs, jsDelivr, unpkg, esm.sh) lets a page run any version of any npm package. Risks: an unpinned `@latest` changing under a published version; a compromised package or CDN (polyfill.io, 2024, injected malware into more than 100,000 sites after the domain changed hands: [Sonatype](https://www.sonatype.com/blog/polyfill.io-supply-chain-attack-hits-100000-websites-all-you-need-to-know), [BleepingComputer](https://www.bleepingcomputer.com/news/security/polyfillio-javascript-supply-chain-attack-impacts-over-100K-sites/)); esm.sh builds modules on request, so its output is not a fixed artifact [belief].
- Recommended: **vendor at publish.** `artefact_publish` scans `index.html` for allowlisted CDN URLs, resolves each to an exact version, fetches it once into R2 by hash, rewrites the URL to `/_artefact/vendor/<sha256>.js` and adds `integrity`. Benefits: immutable versions really are immutable, offline works without opaque responses (which `pwa.md` §5 already worries about), the CSP can drop the CDN hosts for published versions, and a later CDN compromise cannot reach published apps. Drafts can keep live CDN URLs. Fallback if too much for v1: refuse unpinned CDN URLs at publish (a manifest check), and warn.

### 5.6 Prompt injection through artefact content

- Agents read files, documents, comments, logs, hook payloads and screenshots that people, public forms and other agents wrote. That is indirect prompt injection, OWASP's LLM01 ([OWASP LLM01:2025](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)).
- What artefact already does: wraps untrusted content in a marker (`mcp.md` §3); approvals for sharing, deletion and capability grants (concept §10); `connect-src 'self'` and `net` grants; rate limits.
- Add:
  1. **Provenance in every read result**: who wrote each document or file version (`actor`, surface), so the agent and the person can tell owner text from guest text. Claude's tools prefix results with authorship notices; copy that.
  2. **`instructions.md` writable only at `admin`**, and flagged in reads when the last writer is not the owner. It is the file agents are told to trust most.
  3. **No capability can be granted by content**: an agent following text in data must not be able to add a `net` host, a hook, a token or a share without the owner's approval in the hub. Make `capabilities_set` changes to `net`, `sample` and imports always approval-gated, even in v1 (today they wait for a grant at publish, which is the right shape).
  4. **Screenshots are content too**: `artefact_preview` images can carry instructions in rendered text; label them as untrusted in the result.
  5. **Data-to-tool boundaries in jobs**: a `sample` job renders data into a prompt; its output is written to a document only, never executed as tool calls with grants (already true: jobs have no tools).

---

## 6. Recommendations for artefact v1

### 6.1 Keep, change or add, ranked

| Rank | Change | Where | Why |
| --- | --- | --- | --- |
| 1 | **Update MCP to the 2026-07-28 spec**: stateless handler (`createMcpHandler` from the official SDK), no `Mcp-Session-Id`, accept `Mcp-Method`/`Mcp-Name`; `workers-oauth-provider` 1.x with `OAuthResourceServer`, CIMD enabled, DCR kept for older clients; check scopes in code | `mcp.md` §1-2 and open question 1, `ARCHITECTURE.md` MCP section, `DEC-0003` | Current docs describe a deprecated transport and registration path ([Cloudflare](https://blog.cloudflare.com/mcp-v2/), [oauth 1.x](https://developers.cloudflare.com/changelog/post/2026-10-01-workers-oauth-provider-1x/)) |
| 2 | **Agent sessions without MCP sessions**: key by grant plus an optional client header or idle gaps; drop "keyed by MCP session id" | `concept.md` §10, `DEC-0008` | The spec removed protocol sessions |
| 3 | **Enforce the service worker rule** (refuse `Service-Worker: script` except `/_artefact/sw.js`) and clear caches on rollback | `ARCHITECTURE.md` origin isolation, `pwa.md` §5 | Otherwise a bad version survives rollback |
| 4 | **Tighten CSP**: `img-src 'self' data: blob:` plus granted hosts; plan `frame-ancestors` per granted embedder; add CORP on `/_artefact/*`; no COEP by default | `ARCHITECTURE.md` header table, `DEC-0011` | `connect-src 'self'` is bypassed by images |
| 5 | **Draft state in the `ArtefactStore`** (file map, `draftRev`, small files inline; blobs in R2), published maps in D1 | `DEC-0001`, `data-model.md`, `ARCHITECTURE.md` "Files and versions" | One transaction for `baseRev`; live draft events; every artefact gets a store (fine) |
| 6 | **Auto-rebase for `patch` ops** on stale `baseRev`, strict for `replace` and `delete`, optional per-file `ifSha` | `mcp.md` §4.4 | Removes false conflicts between writers of different files |
| 7 | **Pin or vendor CDN scripts at publish** (v1 minimum: refuse unpinned URLs; better: mirror into R2 with SRI) | `ARCHITECTURE.md` CSP, `pwa.md`, `sdk.md` guide | Immutable versions, offline, supply-chain safety |
| 8 | **Add `data_str_replace`** (one string field, unique match, optional `ifVersion`, idempotency key) | `mcp.md` §4 | Mirrors Claude's `db_str_replace`; needed by slides and specs |
| 9 | **Provenance on reads and `instructions.md` at `admin`**; label screenshots untrusted; approval gate on `net`, `sample`, imports, tokens | `mcp.md` §3, §5; `data-model.md` rules | Prompt injection |
| 10 | **Correct platform figures**: DO row 8 MB, WebSocket received message 32 MiB, attachment 16 KiB, tags fixed at accept (10 × 256 chars), 32,768 sockets, SQLite billing since Jan 2026 | `data-model.md` limits, `realtime.md`, `DEC-0004` | Replace UNVERIFIED marks with checked values |
| 11 | **Page writes default to `merge` in kind viewers** and surface logged conflicts to the user | `data-model.md` concurrency, `sdk.md` | Agent and human stop silently overwriting each other's fields |
| 12 | **Expose artefact views as MCP Apps** (`ui://` resource wrapping an embed of the artefact's view, `frameDomains` = its origin) | `mcp.md` (v2 item) | Lets Claude and ChatGPT show an artefact inline; standard and stable |
| 13 | **Name record scopes** (document, per-principal, presence) in the kind contract; fractional order keys everywhere | `concept.md` §4, §15 | Same split as tldraw; avoids per-kind reinvention |
| 14 | **Revise later-kind notes**: `sheet` is less blocked (Univer Apache-2.0 engine, Fortune-sheet MIT ops); `y-partyserver` (ISC) as the first Yjs candidate; Dynamic Workers plus DO Facets as the path for server code and third-party kinds | `concept.md` §5, §15, §16, §18 | New facts since the concept was written |

Keep as they are: one origin per artefact at a zone apex; R2 content-addressed blobs; one SQLite Durable Object per artefact with hibernating sockets and the change feed; `ifVersion` on every agent write; exact-match `patch`; idempotency keys; data not versioned by publish; three content models with a CRDT only for text; one Worker (no Workers for Platforms).

### 6.2 Things to verify in the spike

1. Proxied `*` DNS record plus `*.<base>/*` route serves arbitrary labels, with Universal SSL, on a fresh zone; `*.localhost` in Safari for dev.
2. `createMcpHandler` (official SDK) behind `OAuthResourceServer` with Claude (web and Code) and one other client: CIMD flow, DCR fallback, scopes enforced, refresh tokens, revocation.
3. Whether Claude currently sends any per-conversation identifier usable as an agent session key after the stateless spec.
4. `ArtefactStore`: `transactionSync` for draft writes with inline files; rows written per op with expression indexes (billing); 100 KB statement limit with batched inserts.
5. Hibernation: subscriptions in SQLite survive eviction; attachment at 16 KiB; room join after accept without tags; `setWebSocketAutoResponse` pings; outgoing message size above 1 MiB.
6. `Service-Worker: script` header present in Chrome, Firefox and Safari; `Clear-Site-Data` effect on an installed iOS web app.
7. CSP with `img-src` tightened against LifeOS and a few Claude artifacts moved over (what breaks).
8. Publish-time vendoring: resolving and pinning jsDelivr, unpkg, cdnjs and esm.sh URLs; size and time inside a Worker; SRI hashes.
9. `HTMLRewriter` injection of the runtime as first child of `<head>` on malformed HTML from agents.
10. Browser Rendering (or "Browser Run") screenshot of a draft host behind the app session hand-off: how the headless browser gets a session (a short-lived preview token on the URL, read-only).
11. `@simplewebauthn/server` in workerd (already listed).
12. For v3, not v1: Yjs plus `prosemirror-model` plus `y-prosemirror` applying JSON ops in workerd; `y-partyserver` hibernation and SQLite persistence; Univer headless bundle size.

### 6.3 Uncertain or not found

- Exact Claude artifact sandbox attributes (iframe `sandbox` flags, per-artifact subdomain or shared) are not public beyond the `*.claudeusercontent.com` origin and the CSP rules.
- Gemini canvas preview isolation, Val Town's version model and Townie's edit method, v0's edit format and Stitch's internal storage were not documented in the sources read.
- Licences marked [belief] (Yjs, Automerge, Loro, formula.js, Hocuspocus, y-durableobjects) need a `package.json` check before adoption.
- The DO limits page contradicts itself on Free plan storage per object (10 GB table, 1 GB footnote).
