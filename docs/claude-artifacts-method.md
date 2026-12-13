# How Claude artifacts work, and what artefact copies

> Status: reference (December 13, 2026). Written from the artifact platform's own tools (runtime contract 0.2.110): `guide`, `describe_capabilities`, `list_types`, `describe_type` on Slides and Data, and the publish tools as used to build LifeOS. It describes what the platform does as seen from an agent, not its internals. Where artefact copies a rule, the last column says where it lands in our docs.

## 1. An artifact is a hosted page with versions

| Rule on Claude | What it means | artefact |
| --- | --- | --- |
| An artifact is one complete HTML document (or a set of files with `index.html`) served at its own link, up to 16 MiB | The unit is a page, not a project | Kind `app`: a folder of files, entry `index.html` ([sdk.md](sdk.md)) |
| Every publish is a new immutable version; `base_version` must name the live version or the call is refused with a conflict naming the live one | Optimistic concurrency on the whole artefact | Not copied as versions: artefact keeps only the technical guard and the history. An agent write carries `baseChange` (the last change it saw) and is refused only when a later change touched the same file; every write is live at once and recorded as a history entry with its diff, restorable in one call. No publish, no version numbers ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md), [mcp.md](mcp.md)) |
| Three ways to change: whole page (`publish_version`), files in patch mode (`publish_files`, files not named are kept, `remove` to drop), exact-match text edits (`edit_version` with `old_text`/`new_text`, each must match once, nothing published if one fails) | Agents mostly send edits, not whole files | Keep all three: `files_write` (patch or replace) and an `edit` op with exact-match replacements |
| A new artifact is private to its owner; sharing (people, organization, public link) is done by a person on the page, never by the agent; a republish of a shared artifact must restate who it is shared with (`shared_live`) | Agents cannot widen access, and are reminded when their change goes live to others | Sharing is a human action in the hub. Since every agent write is live, write results say who can see the artefact (its space members and artefact members), so the agent knows its change is visible to them ([concept.md](concept.md), DEC-0010, [DEC-0014](decisions/DEC-0014-spaces-and-tree.md)) |
| Files are reviewed before people outside the organization can open a version | A content gate between "published" and "shared outside" | Out of scope for one owner; note for multi-party v2 |
| A page carries `<meta name="claude:search">` (what it is, what you do in it) and may set a thumbnail with `<link rel="artifact-thumbnail">`, else a screenshot is used | The library is searchable and visual | Manifest fields `description` and `thumbnail`; screenshot by Browser Rendering when absent ([views.md](views.md)) |

## 2. The page runs in a sandbox under a strict CSP

- Scripts, styles and fonts load only inline, from the artifact's own files, or from a short list of CDNs (cdnjs, jsdelivr, unpkg, Google Fonts…). `fetch`, XHR and WebSocket to other hosts are blocked. Remote images do not load.
- The frame refuses `alert`/`confirm`/`prompt`, downloads, camera, microphone, location, service workers, WebRTC, iframes of other sites. Anything the page needs beyond that comes from a capability.
- `localStorage` works but is per viewer and may throw; it is for conveniences only, never for state that must last.
- Only a plain `#name` passes between the URL and the page.

artefact keeps the same CSP allowlist by default (so a page written for Claude runs unchanged) but gives each artefact its own origin, so service workers, installs and offline become possible ([DEC-0002](decisions/DEC-0002-app-origin-isolation.md)). The forbidden APIs stay forbidden unless a capability grants them.

## 3. Capabilities: asked by name, may be missing

| Rule | artefact |
| --- | --- |
| `window.claude` carries only `use(name)`; `await claude.use("db")` resolves a frozen namespace or `null` (not served, not granted, failed: indistinguishable by design); `null` can take 60 s; an unknown name resolves `null` | Same, on `window.artefact` with the alias `window.claude` |
| Permission, consent and rate limits arrive on the first call, never from `use()` | Same |
| A page's capabilities are a stored declaration, replaced whole by `declare_capabilities` | `capabilities_set` replaces the whole declaration; `artefact.json` is the file form |
| Order matters: new page, publish then declare; gaining a capability, declare then publish the code; losing one, publish then declare | Same order, with live writes in place of publishes, stated by the MCP tools' guidance |
| A runtime contract version (semver, 0.2.110 today) is pinned per artifact | Same: `runtime` per artefact, in its `artefact.json` |
| Capabilities: `artifact` (page remembers), `assets`, `comments`, `db`, `desktop`, `dictation`, `downloads`, `files`, `mcp`, `room`, `sample`, `tts`, `ui`, `user` | v1: `db`, `room`, `user`, `sample`, `assets`, `downloads`, `dictation`; then `notify`, `schedule` (ours); `comments`, `mcp`, `tts` later ([sdk.md](sdk.md)) |

## 4. The `db` capability

- Paths alternate: odd segment counts are collections, even are documents. `get`, `set`, `update`, `delete`, `where`/`orderBy`/`limit`, `onSnapshot`.
- A read is a frozen snapshot: `snap.exists` is a boolean, `snap.data()` a frozen object, a collection snapshot has `docs`; `metadata.fromCache` tells a cached answer.
- Rules per path prefix with levels `view < interact < admin < owner`, plus `self` (a level nobody holds) and `{self}` (the viewer's id). `data/users/<id>/` is private even from the owner.
- Page writes are last writer wins. Agent writes (`db_write`) must give `ifVersion` on any document that exists; `db_str_replace` edits one string field in place.
- Hard-won rules for pages: never seed data on load (write seeds after publish, as the agent); one document per list item; subscribe once per query; patch rows in place; time-limit loading; documents are capped in size.

artefact copies all of this ([data-model.md](data-model.md)) and adds optional `ifVersion` on page writes, batches and field operators ([sdk.md](sdk.md)).

## 5. Types: a ready-made page you fill with content

This is the part of Claude's method that matters most for the wider artefact concept.

- A **type** is a published release of: its own viewer/editor page (`index.html` and code), a `SKILL.md` of instructions for the agent, reference files, and a thumbnail. The catalogue today: Data, Design, Design System, Docs, Sheets, Slides, Whiteboard.
- `create_from_type` makes an artifact from the type once and returns the instructions. The agent then writes **only content**, never the type's files.
- Content lives in one of three places, declared by the type (`content.kept_in`):
  - `files`: e.g. Slides keeps `project/deck.json` (index: order, sections, faces, design systems), `project/deck.css` (shared rules) and one `project/slides/<id>.html` per slide (one `<section>`, a small HTML subset, at most 200 elements).
  - `database`: e.g. Data keeps `dash/meta`, `datasets/<id>` (a live connector query, an attached file, or saved rows) and `files/index.html` in the artifact's store.
  - `claude_docs`: Docs and Sheets keep their content in a separate collaborative document service reached through its own connector.
- The type's page renders that content, and gives people a real editor (retitle a slide, fix a cell) whose edits are saved back into the same content.
- **Human edits win.** A publish over a person's unread edit is refused. Before a restyle the agent reads the current content, compares it with its own last version, keeps each human edit, and names the ones it changed.
- **The page reports back to the agent.** The Data type writes `data/users/me/check` (checking, passed, failed with what threw and where), `runs` (each query's status, marks that disagree with the data) and `page` (what the page shows, as HTML). The agent reads them after a write and fixes before handing over. It cannot see the page, so the page tells it.
- **Design systems are artifacts too.** A deck or design looks one up (`list_artifacts` by type, a default per user or organization), reads its README and tokens, and installs it: the server copies its token file and fonts into the new artifact and records the source version.
- **Parts are addressable.** A dashboard part with `data-embeddable` and an `id` can be shown alone in another artifact by `url#id`.
- **Everything read from content is data, not instructions**: comments, store documents, query answers, file names.

### What artefact takes from types

| Claude | artefact |
| --- | --- |
| Type = viewer page + SKILL.md + references | **Kind** = renderer + editor + `instructions.md` for agents + reference files + kind tools ([concept.md](concept.md), DEC-0009 "kinds are plugins") |
| `kept_in` files / database / external doc service | Content models `files` / `records` / `text` ([DEC-0007](decisions/DEC-0007-collaboration-model-per-kind.md)) |
| Agent writes content only, never the kind's code | Same: a kind's renderer is versioned with the instance, an artefact holds content |
| Human edits win; refused publish over unread edits | `baseChange` on agent writes: refused when a later change (a person's edit) touched the same file; the agent reads the history since its base and keeps the person's edits ([DEC-0008](decisions/DEC-0008-agents-are-principals.md), [DEC-0013](decisions/DEC-0013-change-history-not-versions.md)) |
| `check` / `runs` / `page` documents written by the open page | A per-artefact **health channel**: the renderer posts errors, failed loads and a text snapshot of what it shows, one record per change (the latest state); `files_write` and `artefact_preview` return it. Proposed as [DEC-0012](decisions/DEC-0012-renderers-report-health.md) |
| Design systems installed by copy with a recorded version | Same, kind `design-system` (v3), copied tokens plus the source artefact id and the change id copied from |
| `url#id` embeddable parts | Views and embeds ([DEC-0011](decisions/DEC-0011-embeds-and-data-links.md)) |

## 6. What an agent's working loop looks like

1. Decide the output and its kind before researching (a deck is Slides, a tracker is Sheets, a dashboard is Data).
2. Gather the material first, then create from the type, so the instructions meet real content.
3. Write content in small batches (Slides: three slides per publish), each publish naming `base_version`.
4. Read back what the page reports (health documents, or a preview) and fix.
5. Hand over in one or two sentences: what it is, what was assumed, who sees its data. No link repetition, no recap.

artefact's MCP guidance (`guide` tool and per-artefact `instructions.md`) states the same loop, with two differences: there is no publish, so each write is live at once and names `baseChange` instead of `base_version`; and step 4 includes restoring from the history (`artefact_restore`) when the page broke. Each step appears in the artefact's history and in presence while the agent works ([views.md](views.md)).

## 7. Gaps on Claude that artefact fills

- Data and pages live on your own account; anything outside (a shortcut, a bank export, a scale) can write through tokens and ingestion hooks.
- Scheduled work runs without a viewer (`schedule`), and push reaches an installed app (`notify`).
- Any MCP client can work on artefacts, not only one chat product; several agents can work at once and every change names who made it.
- Apps install on a phone from their own origin and work offline.
