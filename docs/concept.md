# artefact: concept

> Status: proposal (December 13, 2026), to be validated. It widens [`brief.md`](brief.md): the brief stays authoritative for v1, which builds only the `app` kind. This document is the target model that v1 must not contradict. Choices are recorded in [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md) to [DEC-0014](decisions/DEC-0014-spaces-and-tree.md); [DEC-0013](decisions/DEC-0013-change-history-not-versions.md) (no versions, a change history) and [DEC-0014](decisions/DEC-0014-spaces-and-tree.md) (spaces and the folder tree) are owner decisions. What could not be checked is marked **UNVERIFIED**; what is a guess about the future is marked **uncertain**.

artefact is a place where you put artefacts, connect any agent that can work on them (Claude or any MCP client), and work on them with other people. An app is one kind of artefact. Documents, slide decks, databases, whiteboards, dashboards and the rest are other kinds, added one at a time. Apps come first because the engine for them is designed and because they are the simplest kind to host: buildless files and a document store.

## Contents

1. [The idea](#1-the-idea)
2. [Vocabulary](#2-vocabulary)
3. [The artefact](#3-the-artefact)
4. [Kinds, content models and views](#4-kinds-content-models-and-views)
5. [Catalogue of kinds](#5-catalogue-of-kinds)
6. [Organising: spaces and folders](#6-organising-spaces-and-folders)
7. [Links and embeds](#7-links-and-embeds)
8. [Sharing and roles](#8-sharing-and-roles)
9. [Multiplayer](#9-multiplayer)
10. [Agents as principals](#10-agents-as-principals)
11. [History and restore](#11-history-and-restore)
12. [Templates](#12-templates)
13. [Search](#13-search)
14. [Import and export](#14-import-and-export)
15. [The kind plugin contract](#15-the-kind-plugin-contract)
16. [On Cloudflare](#16-on-cloudflare)
17. [Roadmap](#17-roadmap)
18. [Open questions](#18-open-questions)

---

## 1. The idea

| Today (v1 design) | Target |
| --- | --- |
| An instance hosts apps | An instance hosts artefacts of several kinds; an app is the kind `app` |
| The owner and their assistant | The owner, invited people, and any number of agents, each a principal with its own identity, role and history |
| The assistant is the editor | Agents and people both edit; each kind says how (agent tools, human editor surface, or both) |
| Apps share data through exports and imports | Any artefact links to, embeds, or reads data from another, under the same grants |

Three things stay as they are:

- **The contract style of Claude artifacts.** A kind's content is something an agent can read and write through few, broad tools; a page asks for capabilities by name and gets `null` when it cannot have one.
- **One Worker on the owner's Cloudflare account.** New kinds add packages to the same deployable, not new services.
- **The owner owns the instance.** Guests are invited into it; it is not a multi-tenant platform.

The closest references, and what is taken from each:

| Reference | Taken |
| --- | --- |
| Claude artifact types (Data, Design, Design System, Docs, Sheets, Slides, Whiteboard, as listed on this account on 13/12/2026; Tasks and Motion were named by the owner and were not in that list) | A type is a ready-made viewer page plus content an agent writes as files or as database documents. artefact's kinds follow the same split: a viewer shipped with the instance, content written by agents and people |
| Forgeron editors (`@forgeron/richtext`, `canvas`, `draw`, `flow`; DEC-0148, DEC-0152, DEC-0154, DEC-0155 in StackForge) | A minimal core and plugins of two halves (a core half with no React or DOM, an editor half); unknown items kept and shown as placeholders. artefact's kind contract has the same shape, and these packages are the editors of several kinds |
| Notion, Airtable | Databases with several views over the same records; pages that embed live views |
| Google Docs, Figma, tldraw | Comments anchored to content, suggestions, presence and cursors; per-record last-writer-wins for canvases, a CRDT for text |

## 2. Vocabulary

| Term | Meaning |
| --- | --- |
| **Instance** | One deployment, one base domain, **one organisation** (its name is the instance name), its members and at least one administrator |
| **Member** | A person of the instance, with the instance role `admin`, `member` or `guest`; each member has a personal space |
| **Space** | A top-level container of artefacts with its own members and their roles: `personal` (one per member), `team` (a team of the organisation, created by an admin) or `shared` (created by any member with chosen people) (§6) |
| **Folder** | A node of the folder tree inside a space, like a Drive folder |
| **Artefact** | A typed thing with a stable id, one live state, its own origin, access, history and comments |
| **Kind** | The type of an artefact: its content format, viewer, editor surface, agent tools, exports and collaboration model (§4) |
| **Content model** | How a kind stores and merges its content: `files`, `records` or `text` (§4) |
| **View** | One way to show an artefact, a URL on its origin with parameters (an app's route, a database's board, a deck in present mode). Views are what get embedded, shared, installed and screenshotted |
| **Data** | Records in an artefact's store that its content reads and writes (an app's collections) |
| **Principal** | Anyone who acts: owner, person, agent, token, job, anonymous visitor |
| **Role** | What a principal may do on an artefact: viewer, commenter, editor, admin, owner (§8) |
| **Change** | One entry of an artefact's history: who changed what, when, with the diff. There are no versions: an artefact has one live state and its history (§11) |
| **Comment** | A thread anchored to a place in an artefact, defined by its kind |
| **Link** | A reference from one artefact to another: a mention, an embed, or a data link |

## 3. The artefact

```mermaid
erDiagram
  INSTANCE ||--o{ SPACE : has
  INSTANCE ||--o{ PERSON : "members (admin, member)"
  SPACE ||--o{ FOLDER : has
  FOLDER ||--o{ FOLDER : "parent of"
  SPACE ||--o{ ARTEFACT : holds
  FOLDER ||--o{ ARTEFACT : groups
  ARTEFACT ||--|| KIND : "is of"
  ARTEFACT ||--o{ CHANGE : "history"
  ARTEFACT ||--o| STORE : "records, text, data"
  ARTEFACT ||--o{ MEMBER : "shared with"
  ARTEFACT ||--o{ COMMENT : has
  ARTEFACT ||--o{ LINK : "points to"
  ARTEFACT ||--o{ GRANT : "capabilities"
  PRINCIPAL ||--o{ MEMBER : is
  PRINCIPAL ||--o{ EVENT : "acts (activity)"
```

| Part | What it is | Where it lives | v1 |
| --- | --- | --- | --- |
| Identity | `id` (`art_…`, never changes, even when the artefact moves), `slug` (host label), `title`, `kind`, `kindVersion`, `space`, `folder` (null at the root), icon | D1 `artefacts` | yes, with `kind = "app"` and the admin's personal space |
| Content | What the artefact is, in its kind's content model: one live state | R2 (file contents by hash), `ArtefactStore` (file map, records, text) | `files` only |
| Data | Optional records the content works on, with rules | `ArtefactStore` | yes (the app's `db`) |
| Capabilities | Powers declared by the content and granted by the owner (`sample`, `net`, imports, hooks, jobs) | `artefact.json` or kind config; D1 `grants` | yes |
| Access | Visibility, members and their roles, agent grants | D1 | owner and agent grants only |
| Instructions | `instructions.md`, the artefact's memory for agents: purpose, structure, conventions, what never to do | a file (files model) or a field (other models) | yes (a file of the app) |
| Comments | Anchored threads | `ArtefactStore`, reserved collection `_comments` | no |
| History | Every change with its actor, summary and diff, append-only (§11) | `ArtefactStore` `history`; D1 `audit` for instance-level actions | yes, attributed (§10) |
| Links | Outgoing references, extracted by the kind | D1 `links` | no |

Every artefact gets its own origin (`<slug>.<base>`, DEC-0002), whatever its kind. The kind's viewer runs there, so the isolation that protects apps from each other protects every kind the same way.

## 4. Kinds, content models and views

### What a kind defines

| Part | Meaning | Example (`slides`) |
| --- | --- | --- |
| Content format | The schema of the content, versioned with `kindVersion` and a `migrate` step | One record per slide: HTML fragment, notes, order key; a theme record |
| Content model | `files`, `records` or `text` (below) | `records` |
| Viewer | The page that renders the content, served on the artefact's origin | Deck viewer: present, grid, single slide |
| Editor surface | Optional human editing in the viewer | Inline text edit, reorder, notes; none for the HTML itself in the first version |
| Views | The named views with their parameters | `present`, `grid`, `slide?id=` |
| Agent tools | MCP tools specific to the kind, on top of the generic ones (§10) | `slides_list`, `slide_set`, `slide_insert`, `slide_move` |
| Exports and imports | Formats in and out | PDF, PPTX, PNG per slide; import PPTX (uncertain) |
| Collaboration semantics | What happens when two principals edit at once | Per-slide records; presence shows who is on which slide |
| Comment anchors | What a comment can point at | A slide and a point on it |
| Text and references | Plain text for search; references to other artefacts | Slide text; embedded views |

### The three content models

Every kind picks one model for its content. The models are few on purpose: each is an engine to build, test and migrate.

| Model | Unit | Concurrency | Realtime | History entry | Engine | Kinds |
| --- | --- | --- | --- | --- | --- | --- |
| `files` | A set of files (`index.html` first), live | Writes apply at once; agents carry `baseChange` and are refused when a later change touched the same file | Pages get an `update` event when files change; the artefact's data is live | Text diff per file with before and after hashes (binary: hashes only) | R2 by hash + file map in the `ArtefactStore` (built in v1) | app, site, design system, motion, file |
| `records` | Documents in collections (a slide, a row, a board item, a frame) | Per-record `version`; agents and the API write with `ifVersion`; pages last-writer-wins per field (`merge`); leases for long tasks | Live snapshots over the store's socket (built in v1) | Field-level patch per document, before and after values | `ArtefactStore` (built in v1) | database, sheet, slides, whiteboard, diagram, design, dashboard, form |
| `text` | A Yjs document | CRDT merge; no conflicts, intent preserved at character level | Yjs updates and awareness over the same socket | Block-level diff plus the Yjs update, grouped per principal and idle pause | Yjs persisted in the `ArtefactStore` (new, v3) | document |

Whatever the model, the history is one table and restore works the same way (§11, [DEC-0013](decisions/DEC-0013-change-history-not-versions.md)).

Why only rich text gets a CRDT: two people typing in the same paragraph is the one case where per-record last-writer-wins loses work that matters. Canvases (whiteboard, diagram, design) and slides edit small items, where per-item or per-field last-writer-wins is what tldraw and Figma are reported to do and is enough (both **UNVERIFIED** in detail). That keeps most kinds on the store v1 already builds. Choice and alternatives: [DEC-0007](decisions/DEC-0007-collaboration-model-per-kind.md).

A kind may also declare **data**: an app has `files` content and a `records` data store; a document may embed views that read other artefacts' data, but has no store of its own beyond its text.

### Views

A view is the unit people and agents see. Every kind declares at least one.

| Use | How a view serves it |
| --- | --- |
| Open | `https://<slug>.<base>/` opens the default view |
| Link to a place | `https://<slug>.<base>/?view=board&group=status` or a kind route |
| Embed | An iframe of the view's URL in another artefact (§7) |
| Install | A view can be installed as a PWA (an app, a database board on a phone) |
| Agent preview | `artefact_preview` screenshots any view (Browser Rendering, when bound) |
| Export | Print-oriented views feed PDF and PNG exports |

## 5. Catalogue of kinds

### Summary

| Kind | What | Content model | Built from | Phase |
| --- | --- | --- | --- | --- |
| `app` | An HTML app with data, realtime, AI, jobs | `files` + data | v1 engine | **v1** |
| `site` | A public multi-page site | `files` | `app` without `db`, public | v2 |
| `file` | Any upload with a preview | `files` (one blob) | R2, browser viewers | v2 |
| `database` | Collections with typed fields and views (grid, list, board, calendar, timeline, gallery, form); tasks is a preset | `records` | `ArtefactStore` | v2 |
| `dashboard` | Charts and numbers from data, each showing its source | `records` (config) + data links | `ArtefactStore`, a chart library | v2 |
| `document` | Rich text with comments, suggestions, live blocks (report) | `text` | `@forgeron/richtext`, Yjs | v3 |
| `slides` | A deck of HTML slides | `records` | `ArtefactStore` | v3 |
| `whiteboard` | A shared infinite canvas | `records` | `@forgeron/draw` on `@forgeron/canvas` | v3 |
| `diagram` | Nodes and edges with auto-layout | `records` | `@forgeron/flow` | v3 |
| `design-system` | Tokens, components, guidelines that other artefacts use | `files` | design tokens as CSS, `@forgeron/ui` as the first example | v3 |
| `design` | Frames of HTML mockups on a canvas | `records` | `@forgeron/canvas` + sandboxed frames | later |
| `sheet` | A grid with formulas | `records` | Univer (Apache-2.0) or Fortune-sheet (MIT), below | later |
| `motion` | A short animation, exported as video | `files` | HTML and CSS animation, a recorder | later |
| `automation` | The jobs and hooks of artefacts as a graph | `records` | `@forgeron/flow` | later, uncertain |

Merged rather than separate kinds:

| Asked for | Where it went | Why |
| --- | --- | --- |
| tasks, project board | `database` preset (fields: title, status, assignee, due; board view by status) | Same records, same views; a separate kind would duplicate the database |
| form | A `form` view of a `database` collection, with a public submit link | A form is an input view over records; responses are rows |
| notebook, report | `document` with live blocks (embedded views, queries, charts) | A report is text plus live numbers; the document kind already holds blocks |
| collection views | `database` | The views are the database's |

Considered and not kept: **code notebooks** (running Python or JavaScript on the server needs server-side code execution, out of scope; a client-only notebook, Pyodide in the viewer, is possible later, uncertain), **video editing** and **maps** (heavy, far from the purpose), **chat threads** (comments cover discussion), **code repositories** (Git hosts exist; an app's files are enough).

### `app` (v1)

| | |
| --- | --- |
| What | A small HTML app with its own data, realtime, AI, jobs and hooks; what the brief describes |
| Format | Files, `index.html` first, `artefact.json` manifest, `instructions.md`; data as collections and documents |
| Renderer | The app's own files, with the in-page runtime injected ([`sdk.md`](sdk.md)) |
| Agents edit | `files_write`, `file_read`, `rules_set`, `capabilities_set`, `jobs_schedule`, `data_*`, `artefact_history`, `artefact_restore` ([`mcp.md`](mcp.md)) |
| Humans edit | They use the app (its data); the source is edited by agents. A code view in the hub is possible later |
| Collaboration | Source: live files, each write a history entry, `baseChange` guard for agents. Data: live, per-record `ifVersion` guard for agents, `room` for presence |
| Exports | Files and data as a bundle (§14); a static copy without data |
| Views | The app itself and its routes, on its one origin |

### `site` (v2)

| | |
| --- | --- |
| What | A public, multi-page site: a landing page, a portfolio, docs |
| Format | Files like an app, several HTML pages, no `db` by default, optional `forms` that post to a database |
| Renderer | The files, served with long caching, without the session hand-off when public |
| Agents edit | Same tools as `app` |
| Humans edit | Through agents; a text-only edit mode on marked regions is possible later (uncertain) |
| Collaboration | Live files with history, like `app` |
| Exports | Static folder (ZIP) |
| Notes | Needs public visibility and a custom domain per artefact (Workers custom domains, **UNVERIFIED** with the wildcard setup). Could stay an `app` with a `site` profile instead of a kind; decide when built |

### `file` (v2)

| | |
| --- | --- |
| What | Any upload: PDF, image, video, audio, Office file, archive |
| Format | One blob in R2 plus metadata; a new upload is a change, and the previous blob stays reachable from the history |
| Renderer | Browser-native viewers for PDF, image, video, audio; text and code highlighted; Office files shown as converted PDF (conversion route **uncertain**: no converter runs in a Worker; Browser Rendering cannot open DOCX) |
| Agents edit | `file_upload` (by URL or small base64), `file_text` (extracted text, for PDF via a PDF text library in the Worker, **UNVERIFIED**) |
| Humans edit | Replace, rename, comment |
| Collaboration | Whole-file replacement, recorded in the history |
| Exports | The original |

### `database` (v2)

| | |
| --- | --- |
| What | One or more collections with typed fields and saved views; Airtable and Notion databases. Presets: tasks, CRM, reading list, inventory |
| Format | A `_schema` record per collection (fields: text, number, select, multi-select, date, checkbox, person, link to record, link to artefact, file, formula later) and `_views` records; rows are documents |
| Renderer | Views: grid, list, board (group by a select), calendar and timeline (by date fields), gallery (by a file field), form (input). Filters, sorts, grouping saved per view |
| Agents edit | `data_*` (generic), `schema_set`, `view_set` |
| Humans edit | Cells inline, cards on the board, form submissions, drag between groups |
| Collaboration | Per-row `ifVersion` for agents, field-level merge, presence on the cell or card |
| Exports | CSV, JSON; XLSX (a library such as `exceljs`, MIT, **UNVERIFIED** in workerd) |
| Key point | An app's collections are records of the same store. A database view over another artefact's collection (LifeOS meals as a grid) is a data link (§7), so the owner can browse and fix app data without a hand-written admin page |

### `dashboard` (v2)

| | |
| --- | --- |
| What | A page of charts, numbers and tables from data; every number shows its query and source, as Claude's Data type promises |
| Format | Records: layout, charts (a declarative chart spec, such as Vega-Lite, BSD-3, or a smaller own spec: to decide), sources (data links to collections of other artefacts, or an HTTP source through a job) |
| Renderer | The dashboard viewer; each widget shows its source on demand |
| Agents edit | `dashboard_set`, `chart_set`, `source_add`; `data_query` to check numbers |
| Humans edit | Arrange widgets, change filters and date ranges |
| Collaboration | Per-widget records |
| Exports | PDF and PNG (print view through Browser Rendering), CSV of each widget |

### `document` (v3)

| | |
| --- | --- |
| What | Rich text: notes, specs, reports, letters; with comments, suggestions, mentions, and live blocks (an embedded view, a query result, a chart) |
| Format | A Yjs document holding the ProseMirror JSON of `@forgeron/richtext` (its plugins define the schema) |
| Renderer | `<RichTextView>` for reading, `<RichTextEditor>` for editing, both from `@forgeron/richtext` |
| Agents edit | `doc_read` (Markdown or JSON with block ids), `doc_edit` (ops: insert after block, replace block, replace text located by a quote, delete, set attributes), `doc_suggest` (the same ops as suggestions) |
| Humans edit | The editor, live with others |
| Collaboration | Yjs CRDT; carets and selections through awareness; comments anchored by Yjs relative positions |
| Exports | Markdown (`toMarkdown`, exists), HTML (`toHtml`, exists), PDF (print view, Browser Rendering), DOCX (the `docx` library, MIT, **UNVERIFIED**) |
| Uncertain | Applying agent ops server-side means running Yjs and the ProseMirror model in the Worker (`y-prosemirror` without a DOM, **UNVERIFIED**). Suggestions (track changes) are a paid Tiptap extension as far as known; ours would be a richtext plugin, real work |

### `slides` (v3)

| | |
| --- | --- |
| What | A deck to present, page through and download |
| Format | One record per slide (HTML fragment in a 16:9 or 4:3 frame, speaker notes, fractional order key), a theme record that may point at a design system |
| Renderer | Present mode (keyboard, fullscreen, presenter notes in a second window), grid, single slide |
| Agents edit | `slides_list`, `slide_set` (HTML of one slide, with `ifVersion`), `data_str_replace` (fix text inside a slide), `slide_insert`, `slide_move`, `slide_delete`, `theme_set`; `artefact_preview` per slide |
| Humans edit | Reorder, notes, inline text edits on marked text, comments on a point |
| Collaboration | Per-slide records: two editors on different slides never collide; on the same slide the second write is refused (agents, stale `ifVersion`) or last-writer-wins (page) with presence warning |
| Exports | PDF (Browser Rendering), PNG per slide, PPTX (`pptxgenjs`, MIT, as images or best-effort text, uncertain fidelity) |
| Why HTML slides | Agents write good HTML; Claude's Slides type works the same way |

### `whiteboard` (v3)

| | |
| --- | --- |
| What | A shared infinite canvas: notes, shapes, arrows, frames, pen, images |
| Format | The `forgeron/draw` board items (version 1), one record per item |
| Renderer | `<DrawEditor>` with its plugin presets; unknown kinds kept as placeholders (DEC-0154 in StackForge) |
| Agents edit | `board_read` (items summarised, by frame), `board_apply` (add, update, delete, connect, group, in one call), `board_layout` |
| Humans edit | The draw editor, with live cursors |
| Collaboration | Per-item records, per-field last-writer-wins; the canvas history becomes per-user undo over records (to design: `@forgeron/canvas` history is local patches today) |
| Exports | SVG, PNG (exist in `@forgeron/draw`), board JSON |

### `diagram` (v3)

| | |
| --- | --- |
| What | Flowcharts, architecture and sequence-like diagrams with automatic layout |
| Format | `@forgeron/flow` graph (nodes with ports, edges, groups), one record per node and edge |
| Renderer | `<FlowCanvas>`; layered auto-layout (exists) |
| Agents edit | `diagram_apply` (nodes and edges), import from Mermaid source (a Mermaid parser in the Worker, **uncertain**) |
| Humans edit | Drag, connect, relabel |
| Collaboration | Per-record, like the whiteboard |
| Exports | SVG, PNG, Mermaid (subset) |
| Note | Could become a whiteboard plugin instead of a kind; kept separate because its model (typed ports, layout) differs |

### `design-system` (v3)

| | |
| --- | --- |
| What | A brand's tokens (colours across themes, type scale, spacing, radius), components with live previews, guidelines and assets, used by other artefacts |
| Format | Files: `tokens.json` (W3C design tokens format, draft status **UNVERIFIED**), generated `tokens.css`, components as HTML and CSS snippets, `README.md`, assets |
| Renderer | A browsable reference: token tables, live component previews, guideline pages |
| Agents edit | `files_write`; `ds_tokens` to read tokens as data |
| Humans edit | Through agents; a token editor later |
| Collaboration | Live files with history, like `app` |
| Use by others | An app, slides or a design installs a design system by copy: the instance copies its `tokens.css` and fonts into the consumer and records the source artefact id and the change id copied from. Taking a newer state is an explicit change of the consumer, so a design-system edit never restyles its consumers by surprise |
| Exports | Tokens as JSON and CSS, the whole as a bundle |

### `design` (later)

| | |
| --- | --- |
| What | Mockups, screens, landing pages, posters: live artboards on a canvas, like Claude's Design type |
| Format | One record per frame: bounds, HTML and CSS source, name; optional design-system pin |
| Renderer | `@forgeron/canvas` with each frame rendered in a sandboxed iframe (opaque origin) on the design's origin |
| Agents edit | `frame_set`, `frame_list`; `artefact_preview` per frame |
| Humans edit | Arrange frames, comment; editing inside a frame stays with agents in the first version |
| Collaboration | Per-frame records |
| Exports | PNG, SVG (uncertain for HTML frames), HTML; "promote a frame to an app" creates an `app` from its source |
| Why later | Many iframes on a pannable canvas is a performance question to measure first |

### `sheet` (later)

| | |
| --- | --- |
| What | A spreadsheet: a grid with formulas, for trackers and small models |
| Format | One record per row (`rows/<id>` with cells by column id), column records, a sheet record; formulas stored as text, values cached |
| Renderer | A virtualised grid (own, or a permissive library, to find) |
| Agents edit | `sheet_read` (A1 ranges, values or formulas), `sheet_write`, `sheet_format` |
| Humans edit | Cells, fill, sort, filter |
| Collaboration | Per-row records, per-cell merge |
| Exports | XLSX, CSV |
| Engine | HyperFormula is GPLv3 or commercial: refused by the dependency rules. Two permissive candidates exist ([research note](research/holding-artefacts.md) §3.6): **Univer** (Apache-2.0, grid and formula engine with a headless runtime; its collaboration and import or export are paid, and would be our records layer anyway; bundle size **UNVERIFIED**) and **Fortune-sheet** (MIT, emits ops per change that map onto per-row records; pre-1.0). Less blocked than first thought; the remaining work is collaboration and where recalculation runs. The `database` kind covers most tracker needs before |

### `motion` (later)

| | |
| --- | --- |
| What | A short animation: an animated logo, a social clip, an explainer loop |
| Format | Files: HTML, CSS and JavaScript animation with a declared duration and size |
| Renderer | The animation in a player with scrub and loop |
| Agents edit | `files_write`, `motion_render` |
| Exports | MP4, WebM, GIF; recording in Browser Rendering (screencast support **UNVERIFIED**) or in the viewer with WebCodecs (browser-dependent) |
| Why later | The export path is unproven |

### `automation` (later, uncertain)

| | |
| --- | --- |
| What | The jobs and hooks of one or several artefacts drawn as a graph: trigger, steps, targets |
| Format | `@forgeron/flow` graph that compiles to the declarative jobs and hooks of [`ARCHITECTURE.md`](ARCHITECTURE.md#jobs) |
| Why uncertain | Jobs and hooks are declarative and small in v1; a visual editor pays only if they grow (server-side code would be its own decision) |

## 6. Organising: spaces and folders

Spaces work like Notion's, folders like Google Drive's. Choice: [DEC-0014](decisions/DEC-0014-spaces-and-tree.md) (owner decision).

### Members and spaces

An instance is **one organisation** (for example EDICIA): there is no organisation object above the instance, and another organisation deploys its own. It has **members**, each with an instance role: `admin` (configures the instance, invites people, creates teams), `member` (joins teams, creates shared spaces) or `guest` (only what it is invited to, v2). The person who deploys is the first admin.

| Space type | Created by | Members | Example |
| --- | --- | --- | --- |
| `personal` | The instance, one per member, with the member | That member only | "Ely" |
| `team` | An admin, who configures its name, description, members and their roles; a team admin manages it afterwards | Chosen by the admin | "IA", "Qualité", "Produit", "Direction" in EDICIA |
| `shared` | Any member, freely, from the sidebar | The people the creator chooses; the creator is its first space admin | A side project, a couple, a client |

Each space member holds a role in the space (§8). Being a member of a space gives that role on every artefact in it.

### The folder tree

- Inside a space, folders form a real tree, as in Drive: a folder has a parent (or none, at the root of the space), a name, and holds artefacts and other folders. A folder never spans two spaces.
- A folder may show a cover artefact (a document or dashboard) when opened; there is no separate "project" concept: a folder with a cover document and a tasks database is a project.

### Stable ids and placement

- Every artefact has a unique id (`art_…`) that never changes. It is how links, embeds, grants, history and audit refer to it, so an artefact can be traced wherever it moves. Its slug, and so its origin, does not change on a move either.
- **By default a new artefact goes to the root of its creator's personal space.** An agent creates in the personal space of the person it acts for, unless it names another space and folder it may write to.
- Moving an artefact (between folders, or between spaces) is a change in its history and an entry in the audit of the spaces involved. A move to another space changes who inherits access, so it needs admin on the artefact and editor on the target space, and approval when an agent asks (v2).

| Feature | v1 | Later |
| --- | --- | --- |
| Members | The admin only | Invitations, `member` role (v2) |
| Spaces | The admin's personal space | Teams and shared spaces (v2) |
| Folders | The tree in the personal space, in the hub and through MCP | |
| Pins and recents | Recents | Pins per member |
| Trash | Soft delete, 30 days (exists for apps) | |

## 7. Links and embeds

| Link | Example | How | Access |
| --- | --- | --- | --- |
| Mention | A document names a slide deck | `artefact://<id>` reference in content; rendered as a chip with title and icon | The chip shows only what the viewer may see; otherwise "no access" |
| Embed | A document shows a live app view, a dashboard shows a board | An iframe of the target's view URL on the target's origin, with view parameters | The viewer's own role on the target applies; no access shows a placeholder |
| Data link | A dashboard reads an app's `sessions` collection; a database views LifeOS meals | Exports and imports, generalised from apps to any artefact with a store ([`data-model.md`](data-model.md#cross-app-sharing)) | A grant the owner approves on the reading artefact; level `min(principal, export)` |

- Each kind's core half extracts outgoing references (`@forgeron/richtext` has `referencesOf` already); the Worker stores them in D1 `links` after each change (debounced for live kinds), which gives backlinks.
- Embeds never run the target's code in the host's origin: an embed is the target's own origin in a frame. Embedded frames are same-site with the host, so the target's host-only session cookie is sent (Safari's handling of same-site frames with partitioned storage, **UNVERIFIED**).
- An embed always shows the target's live state; there are no versions to pin ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)).
- Choice: [DEC-0011](decisions/DEC-0011-embeds-and-data-links.md).

## 8. Sharing and roles

### Visibility

| Visibility | Who can open | Typical use | Phase |
| --- | --- | --- | --- |
| `private` | Members of the artefact's space, members of the artefact, granted agents | Default | v1 (admin only) |
| `link` | Anyone with the link, at a chosen role (viewer or commenter), signed in or not, optional expiry | Show a deck to a client | v2 |
| `public` | Anyone, view only; indexable if asked | A site, a form's submit page | v2 |

### Roles

Roles are names for the four levels the rules already use ([`data-model.md`](data-model.md#access-rules)), plus a comment permission. Rules written for v1 keep their meaning.

| Role | Level | Can comment | Meaning per model |
| --- | --- | --- | --- |
| Viewer | `view` | no | See the views |
| Commenter | `view` | yes | See, comment, suggest (document) |
| Editor | `interact` | yes | `records` and `text`: edit the content. `app`: use the app and write data the rules allow |
| Admin | `admin` | yes | Everything but ownership: share, move, restore from history, change rules and capabilities; for `files` kinds, edit the source |
| Owner | `owner` | yes | The instance admin, and the member of a personal space on its artefacts |

- **Space membership gives access**: a space member's role in the space applies to every artefact in it (§6).
- **Per-artefact sharing beyond the space** stays possible: an artefact can have its own members, a share link or public visibility.
- Effective role = the highest of the space role and the artefact role, unless the artefact is **restricted**, where only artefact members count.
- Guests sign in with a passkey after an invitation link. Email magic links need outgoing mail from the Worker (Cloudflare's email sending options, **UNVERIFIED**); invitation by copied link works without it.
- Anonymous visitors of a `link` or `public` artefact are the principal `anon` at `view`; a public form writes as `anon` at `interact` only on the collection its rule opens.
- Choice: [DEC-0010](decisions/DEC-0010-people-and-sharing.md).

## 9. Multiplayer

| Feature | How | Phase |
| --- | --- | --- |
| Presence | The store's `room` (exists): who is here, on which view, with which colour; agents appear with an agent badge (§10) | v1 for apps (`room`); v2 in every kind's viewer |
| Cursors and selections | Room presence with kind-defined positions (canvas coordinates, slide id, cell); `text` uses Yjs awareness | with each kind |
| Comments | Threads in the reserved `_comments` collection of the artefact's store: anchor (kind-defined), body (minimal richtext JSON), author principal, resolved flag, replies. Live through the store's snapshots, like any data | v2 |
| Comment anchors | app: view route + element selector + point (fragile when the page changes; shown as "outdated" when the selector no longer matches); document: Yjs relative positions; slides: slide + point; whiteboard and design: item or point; database: row and field; file: page and region | with each kind |
| Suggestions | Document only: proposed changes shown inline, accepted or rejected; agents can be required to suggest instead of edit (§10). A per-document policy, not a review workflow | v3 |
| Mentions | `@person` or `@agent` in comments and documents; creates a notification | v2 |
| Notifications | D1 `notifications` per principal: mentions, replies, approvals, shares; shown in the hub; Web Push to installed PWAs once push lands ([`pwa.md`](pwa.md)) | v2 |
| Follow | Subscribe to an artefact's activity | v2 |

## 10. Agents as principals

An agent is a principal like a person: it has an identity, holds roles, appears in presence and history, and can be mentioned. Choice: [DEC-0008](decisions/DEC-0008-agents-are-principals.md).

The hub has no dedicated "Agents" section ([DEC-0014](decisions/DEC-0014-spaces-and-tree.md)). What agents do appears where people's actions appear: in an artefact's history, in the audit of a space, and in presence while they work. Their grants are managed with the other accesses.

### Identity

| Agent type | How it connects | Identity | Phase |
| --- | --- | --- | --- |
| Delegated agent | Any MCP client through OAuth (Claude, Claude Code, Cursor, others) | `agt_…` per (client registration, person who granted it); name and icon from the client's metadata, renamable | v1 (the owner's grants) |
| Service agent | A script or bot with an API token marked `agent` | `agt_…` owned by a space, its own role | v2 |
| Instance agent | A job that calls `sample` | The job's identity, shown as "job: evening report" | v1 (jobs) |

### Scopes and limits

- A grant names scopes (`artefacts:read`, `artefacts:write`, `data:write`, `share:write`…), a set of artefacts, folders or spaces, and a maximum role.
- Effective role on an artefact = min(the grantor's role, the grant's maximum role). An agent never exceeds the person it acts for.
- Per-artefact policy can tighten it: "agents may only suggest in this document", "agents may not change the rules of this app".

### Sessions, visible live

- An **agent session** is the run of tool calls under one grant, keyed by the grant plus idle gaps of 15 minutes (or an optional client header). The stateless MCP revision `2026-07-28` removed protocol sessions, so there is no MCP session id to key on ([research note](research/holding-artefacts.md) §4.3).
- Each mutating tool call updates the agent's presence in the target artefact's room for 60 seconds ("Claude is editing slide 3", "Claude wrote 12 documents in `meals`"). No tool is needed: the Worker emits it when it routes the call. Cost: one room message per call.
- The hub shows each session in the history of the artefacts it touched and in the audit of their spaces: agent, artefacts touched, calls, errors; while it runs, a stop button revokes the session's tokens.

### Approvals for risky actions

| Action | Default |
| --- | --- |
| Make an artefact `public` or create a share link | approval |
| Share with a new person | approval |
| Delete an artefact | approval |
| Loosen rules (already flagged by `rules_set.exposes`) | approval |
| Create API tokens | approval |
| Delete more than 50 records in one session | approval |
| Grant a new capability that spends (`sample`) or reaches out (`net`) | approval |
| Write data, edit content, change files | allowed at once, attributed, restorable from the history; there is no review step ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)) |
| Move an artefact to another space | approval |

A tool that needs approval returns `APPROVAL_REQUIRED` with an approval id and a hub URL; the owner approves or refuses in the hub (and by push later); the agent retries with `approvalId`. Approvals are never automatic and never granted by another agent. Phase: v2; in v1 the sensitive scopes of [`mcp.md`](mcp.md#2-authorization) and the `exposes` warning cover part of it.

### Attribution and audit

- Every change records `actor` (principal id), `on_behalf_of` (the person for a delegated agent), `session`, and `tool` or `surface` (page, hub, API, job). v1 records them for every change.
- History shows "Claude (for Ely) changed index.html and artefact.json", "Ely edited row 12", "Claude (for Ely) moved it to Clients/Acme". Per-character attribution in documents (who typed this sentence) needs Yjs client ids mapped to principals: possible, extra work, v3 or later.

### Several agents at once

| Model | Default | Later |
| --- | --- | --- |
| `files` | Writes apply at once; each agent write carries `baseChange`, and one that touches a file changed since is refused; the agent rereads | |
| `records` | `ifVersion` per record; leases for "one writer at a time" tasks | |
| `text` | CRDT merge; presence shows each agent's block; policy can force suggestions | Soft block locks |

### Mentioning an agent

A comment that mentions an agent goes to that agent's inbox (an `inbox` tool and a subscribable MCP resource). MCP clients pull: whether a client acts on a notification without a person prompting it is **uncertain** and client-dependent. An instance agent (a `sample` job subscribed to mentions) can answer without an external client; later.

## 11. History and restore

> Supersedes the former "Versions, drafts and review" section: there are no versions, drafts, publish or review. Choice: [DEC-0013](decisions/DEC-0013-change-history-not-versions.md) (owner decision).

An artefact has **one live state**. Every change, by a person, an agent, a hook or a job, applies immediately and adds one entry to the artefact's history. Safety comes from seeing every change and undoing it, not from a publish step.

### A history entry

| Field | Meaning |
| --- | --- |
| `id` | `chg_…`, sortable by time |
| `at` | When |
| `actor`, `on_behalf_of`, `session`, `surface` | Who: a person or an agent, and for whom; through which session and surface (page, hub, MCP, API, hook, job) |
| `summary` | One line: "changed index.html, artefact.json", "updated 3 documents in `meals`", "moved to Clients/Acme" |
| `diff` | `files`: unified text diff per file with before and after hashes (binary files: hashes only). `records`: field-level patch per document with before and after values. `text`: block-level diff plus the Yjs update. Metadata (title, move, sharing, rules, capabilities): old and new values |
| `size` | Bytes the entry stores |

History is append-only, kept in the artefact's `ArtefactStore`; file contents stay content-addressed in R2, so any past file can be read from its hash. Retention: keep everything; compact later only if size requires it.

### Restore

- **Undo a change**: apply its inverse. Refused, naming the later changes, when they touched the same files or fields; then restore a state instead.
- **Restore a state**: bring the artefact, or some of its files or collections, back to how it was as of a change.
- Both are a **new change**, attributed to whoever restored; nothing is rewritten, so a restore can itself be undone.

### Seeing it

The hub shows the history of each artefact and the audit of each space: who, when, summary, and the diff on demand, with a restore button. Agents read it with `artefact_history` and restore with `artefact_restore` ([`mcp.md`](mcp.md)).

### The technical guard for agents

Agents and the API send `baseChange`, the id of the last change they saw (and `ifVersion` per document for records). A write is refused with `CONFLICT` when a later change touched the same file or document, so an agent never overwrites a human edit it has not read. This is a concurrency check, not a version: people never see it.

## 12. Templates

- Any artefact can be saved as a template: its kind, its content as of a change (the live state by default), optional seed data, `instructions.md`, declared capabilities (never grants).
- `artefact_create { kind, template }` replaces `template_install`; v1's `templates/lifeos` becomes the first template of kind `app`.
- Templates ship with the instance (`templates/`) or are saved from the hub into the instance; a shared catalogue across instances is out of scope.

## 13. Search

| Part | How | Phase |
| --- | --- | --- |
| Titles, kinds, folders | D1 query | v1 (hub filter) |
| Full text | Each kind's core half gives plain text (`toText`); the Worker indexes it in D1 FTS5 after each change, debounced for live kinds (D1 supports FTS5, checked in the [research note](research/holding-artefacts.md) §4.5) | v3 |
| Data | `data_query` per artefact; no cross-artefact data search | |
| Semantic | Vectorize with Workers AI embeddings | later, optional |
| Access | Results filtered by the searcher's roles; agents search only their grant | |

An MCP `search` tool lands with full text.

## 14. Import and export

- **Bundle**: one format for every kind, a folder or ZIP with `artefact.json` (kind, kindVersion, title, capabilities), the content in its model's form (files; records as JSON lines; text as ProseMirror JSON plus the Yjs state), data, comments, `instructions.md`. `artefact export` (exists for apps) writes it; import reads it back into any instance.
- **Kind formats** are listed per kind in §5. Exports that need a browser (PDF, PNG) run through Browser Rendering when bound; otherwise the viewer offers them client-side (print to PDF, canvas to PNG).
- **Imports from elsewhere**, by phase: CSV into a database (v2), Markdown and DOCX into a document (v3, DOCX uncertain), Mermaid into a diagram (v3, uncertain), a Claude artifact's HTML into an app (v1: it is files).

## 15. The kind plugin contract

A kind is a package with two halves, like Forgeron's editor plugins. Choice: [DEC-0009](decisions/DEC-0009-kinds-are-plugins.md).

| Half | Runs | Holds |
| --- | --- | --- |
| **Core half** | Worker and tests; no DOM, no React, no `node:*` | `id`, `name`, icon name, `kindVersion`, `model` (`files`, `records`, `text`), content schema (zod), `validate`, `migrate(content, from)`, `toText`, `referencesOf`, default rules and capabilities, comment anchor schema, views (names and parameter schemas), agent tools (MCP name, description, input and output schema, handler written against the content-model port), exports and imports that are pure functions, template seeds |
| **Viewer half** | Browser, on the artefact's origin | A built bundle served at `/_artefact/kinds/<id>/<version>/`: renders the views, the optional editor surface, presence and comment UI; uses the same in-page runtime as apps (`db`, `room`, `user`, `assets`) |

Rules:

- The core (registry, `ArtefactStore`, auth, MCP host, API, hub shell) knows kinds only through this interface. Adding a kind is a new package (`packages/kind-<id>`) and one line in the Worker's kind list.
- The hub renders a kind from declarative data (icon, create form fields, list columns, detail tabs) and shows the viewer in an iframe for the rest; it imports no kind code.
- The `app` kind is the degenerate case: its viewer is the app's own files plus the runtime.
- **Graceful degradation**: an artefact whose kind is not installed (a package removed, an older instance importing a bundle) stays listed, read-only, with its raw content exportable, the way unknown items are kept in Forgeron boards.
- Kinds are trusted code shipped with the instance. Third-party kinds loaded at run time would need sandboxed server code (Worker Loader or similar, **UNVERIFIED** availability); not before a decision.

### What the contract copies from Claude's types

Claude's artifact types already work this way, and the contract follows them closely. The details are in [claude-artifacts-method.md](claude-artifacts-method.md); in short:

- **A kind ships `instructions.md` for agents**, the equivalent of a type's `SKILL.md`, plus reference files. `artefact_create {kind}` returns them, so an agent learns the format at the moment it needs it.
- **Agents write content, never the kind's code.** A kind declares where its content lives (`files`, `records`, `text`), as a type declares `kept_in` (files, database, external doc service).
- **Content formats stay small and editable by both sides**: Slides keeps an index, one shared stylesheet and one HTML section per slide; Data keeps datasets and a page in its store. The editor a person uses writes back into the same format.
- **Human edits win.** An agent write over a person's unread change is refused (`baseChange`); the agent reads the history since its last change, keeps what the person changed, and says what it overruled.
- **The renderer reports back.** The open viewer posts a health record (errors, failed loads, a text snapshot of what it shows), like the Data type's `check`, `runs` and `page` documents, and `artefact_preview` returns it. An agent cannot see the page; the page tells it.
- **Design systems are installed by copy** with the source artefact and change recorded, and **parts are addressable** (`artefact-url#part-id`) for embeds.

## 16. On Cloudflare

What each phase adds to the one deployable:

| Need | Piece | New? |
| --- | --- | --- |
| Registry of artefacts, members, spaces, folders, links, notifications, search index | D1 tables | new tables, same database |
| File map, records, data, history, comments, presence | `ArtefactStore` (one Durable Object per artefact, SQLite) | renamed from `AppStore`, same class |
| Text CRDT | Yjs updates and snapshots in a table of the same `ArtefactStore`, synced on the same socket | v3; a Yjs provider for Durable Objects exists as community code (licence and fit **UNVERIFIED**); writing our own is small |
| Files (content-addressed, referenced by history entries), blobs, exports | R2 | same bucket |
| PDF and PNG exports, previews | Browser Rendering | optional binding, as today |
| Viewer bundles | Workers Static Assets | same |
| Full-text search | D1 FTS5 (supported) | v3 |
| Invitation mail | an email sending service | v2, **UNVERIFIED** |

Cost stays dominated by Durable Object requests and duration, which hibernation keeps small for one owner and a few guests. A `text` kind keeps its object awake while someone types; that is expected and short.

## 17. Roadmap

### v1: apps, on a generic skeleton

v1 is the brief, unchanged in scope. What changes is naming and a few columns, so that later kinds do not need a migration of the core.

**What v1 must already respect:**

| Rule | Concretely |
| --- | --- |
| Artefacts are typed | D1 `artefacts` (not `apps`) with `kind`, `kind_version`, `space_id`, `folder_id`; v1 writes `kind = "app"` |
| Spaces and folders | D1 `members`, `spaces` (with `type`), `space_members`, `folders`; v1 has the admin and their personal space, with folders; new artefacts go to its root |
| One origin per artefact, whatever its kind | Host label = artefact slug; reserved names hold for all kinds |
| One store class | `ArtefactStore`, keyed by artefact id; `_`-prefixed collections reserved (comments, schemas and views later) |
| Generic MCP surface | `artefacts_list`, `artefact_create { kind }`, `artefact_history`, `artefact_restore`, `artefact_move`, `artefact_preview`, `artefact_logs`, `spaces_list`, `folders_*`; content-model tools `files_write`, `file_read`, `data_*`; scopes named `artefacts:*` and `data:*` |
| One history for every model | `history` table in the `ArtefactStore`, append-only, kept; no versions table |
| Attribution | Every change and grant records `actor`, `on_behalf_of`, `session`, `surface`; MCP clients get `agt_` principal ids |
| Kinds behind an interface | `packages/kind-app` holds the app's manifest validation and tools behind the kind contract, even as the only kind (or, if that slows v1 down, the interface is written and `app` implements it inside the Worker; to decide at step 1) |
| Instructions for every artefact | Resource `artefact://{artefact}/instructions.md`, a file for `files` kinds |
| Export bundle carries the kind | `artefact.json` of the bundle names `kind` and `kindVersion` |

**What v1 does not do**: other kinds, guests and sharing, teams and shared spaces, comments, approvals, search beyond titles.

### v2: people, and the kinds that reuse the store

| Order | Item | Why here |
| --- | --- | --- |
| 1 | Members and invitations, teams and shared spaces, sharing (`link`, `public`), roles | Collaboration features mean nothing until a second person can come in |
| 2 | Comments, mentions, notifications | Built on `_comments` in the store; used by every later kind |
| 3 | Agent presence, sessions in history and audit, approvals, service agents | Makes agents first-class once others can see them |
| 4 | `database` (with tasks and form) | `records` on the existing store, no new engine; gives an admin view over app data at once |
| 5 | `dashboard` | Data links already exist (exports and imports); turns app data into reports |
| 6 | `file`, `site` | Small: R2 and the `files` model, plus public visibility from item 1 |

### v3: the new engine and the canvases

| Order | Item | Why here |
| --- | --- | --- |
| 1 | `document` with Yjs, suggestions, live blocks | The one new content model; `@forgeron/richtext` already wires Yjs; live blocks reuse embeds |
| 2 | `slides` | `records`, HTML slides like apps; needs comments on points and design-system theming |
| 3 | `whiteboard`, `diagram` | `@forgeron/draw` and `flow` exist; the work is multi-user undo over records |
| 4 | `design-system` | Needed by slides and designs to look consistent; `files` model, installed by copy |
| 5 | Full-text search | Worth it once text-heavy kinds exist |

### Later

`design` (measure many iframes on a canvas first), `sheet` (choose Univer or Fortune-sheet, collaboration on records), `motion` (export path), `automation` (if jobs grow), history compaction (if size requires it), third-party kinds (sandboxed code), semantic search.

**Why this order overall**: each phase adds at most one new engine. v1 builds `files` and `records`; v2 uses them for people and data kinds; v3 adds `text` and reuses Forgeron's editors; later items each wait on one unproven dependency named above.

## 18. Open questions

| Question | Blocks | Known state |
| --- | --- | --- |
| Is `kind-app` a package in v1, or the interface only? | v1 step 1 | Package is cleaner; interface only is faster. Decide at the start |
| MCP tool count as kinds grow | v3 | Generic + content-model tools are always listed; kind tools only for installed kinds. If clients degrade with many tools, fold kind tools into one `kind_call { artefact, op, args }` described by `guide` |
| Per-user undo on `records` canvases | v3 | `@forgeron/canvas` history is local patches; undo of one's own changes over a shared store needs design |
| Yjs and ProseMirror in workerd for agent edits | v3 | **UNVERIFIED**; spike before committing to server-side `doc_edit` |
| Suggestions in the editor | v3 | Our own richtext plugin; size unknown |
| `site` as kind or `app` profile | v2 | Decide when built |
| Guest sign-in without email | v2 | Invitation link plus passkey works; email is optional |
| Agent inbox and whether clients act on it | v2 | Client-dependent, **uncertain** |
| Office previews and DOCX or PPTX import | v2, v3 | No converter in a Worker; maybe client-side libraries, fidelity uncertain |
| Video export for `motion` | later | Browser Rendering screencast **UNVERIFIED** |
| History size and compaction | later | Keep everything; measure growth of page-write entries on busy apps before designing compaction |
| A member's personal space when they leave | v2 | Proposal: the admin moves its artefacts or they are deleted after 30 days ([DEC-0014](decisions/DEC-0014-spaces-and-tree.md)) |
