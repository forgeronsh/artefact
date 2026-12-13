# artefact: views of the hub

> Status: design (December 13, 2026). Derives from [`brief.md`](brief.md). Prototype: [`prototype/hub/index.html`](../prototype/hub/index.html), screenshots in `prototype/hub/shots/`.
> [`concept.md`](concept.md) wins on concepts (artefact, kind, space, folder, role, phases); this document follows it and only adds how the hub shows them.

The hub is where people find, open, comment on and share their artefacts, and where they see what people and agents changed. v1 builds only **apps**; the other kinds are designed here so the hub does not have to be reshaped when they arrive. Phases follow `concept.md` §5: **v1** app; **v2** site, file, database, dashboard; **v3** document, slides, whiteboard, diagram, design-system; **later** design, sheet (motion is in the concept but not shown in the hub). A form is a view of a database collection and tasks is a database preset, not kinds. A kind that is not built carries its phase as a bracket tag (`[V2]`, `[V3]`, `[LATER]`) wherever it appears.

## 1. Principles

1. **One library of heterogeneous items.** An artefact is the unit: it has a kind, a stable id, a place (a space and a folder), a history of changes, comments, people, data and access. Every list, card, panel and command treats every kind the same way; only the viewer changes. (Google Drive, Figma file browser, Claude artifacts.)
2. **No versions, a history.** There is nothing to publish, approve or roll back. Every change by a person or an agent applies at once and becomes one entry in the artefact's **History** (who, on behalf of whom, when, a one-line summary, the diff). Safety comes from the audit: every change and access event of the instance is in one append-only list, and any earlier state can be restored, which adds a new entry and deletes nothing. (Google Docs version history, Notion page history, Git log.)
3. **Spaces like Notion, folders like a drive.** An instance is **one organisation** (EDICIA). Each member has a **Personal** space; admins create **Teams** inside the organisation (Direction, Produit, Qualité, IA); members create **Shared** spaces freely. Each space opens on a calm **home** (Notion teamspace home); inside it, folders and artefacts form a tree with **one breadcrumb**, as in Google Drive.
4. **Linear's shell, one header row.** Sidebar, one top bar per page that holds the breadcrumb, the view's filter, ordering, layout and `New`; no second title or count in the page. List rows 44 px high, keyboard first, a detail that keeps the list one `Esc` away.
5. **The viewer is the page.** Opening an artefact gives the viewer most of the width and a side panel of fixed tabs for everything around it (overview, history, comments, people, data, access). The panel is the same for every kind. (Figma, Pitch, Google Docs.)
6. **Agents act for someone, and say so.** There is no Agents section. An agent is a connected MCP client acting **on behalf of a member**, with that member's role. It appears wherever an actor appears (presence, History, audit, comments, Connections), always written as "Claude Code for You" with a square-with-bolt avatar, never only a colour.
7. **Forgeron's language.** Near black with film grain, Forge Sans pixel type for marks and numbers, Silkscreen bracket tags (`[LIVE]`, `[V2]`), Geist for text, square corners, a neutral accent (off-white `#ededed` in Forge, `#111` in Atelier), a pixel mark of two stacked sheets (an artefact and the layer behind it) as the logo; the bolt stays for agents only. No orange anywhere: status colours are the only colours (green ok, yellow notice, rose error), always with a word. Diffs use the same tokens: added lines on a 12 % green tint, removed lines on a 12 % rose tint, text in the ink colour.

## 2. Information architecture

```text
instance = one organisation (EDICIA), one deploy, admins
├── spaces
│   ├── Personal         one per member, only them
│   ├── Teams            created by admins in Settings · Teams (IA, Qualité, Produit, Direction); team admins manage members
│   └── Shared           created by any member from the sidebar (Forgeron, Couple, Voyage Lisbonne)
│       ├── home         name, description, recently edited, start here, contents
│       └── folders/…/artefacts   a tree; each artefact: kind · af_ id · history · comments · data · access
├── library             every artefact you can open, across spaces, filtered by kind
├── recents             what you or others touched, by day
├── favourites          your stars, shared across spaces (Arc favourites)
├── inbox               mentions · comments · agent questions · system notices
└── settings (modal)    General · Members · Teams · Connections · Audit · Model · Appearance · Export
```

- **Organisation**: there is one per instance and it has no page of its own; its name heads the Teams group in the sidebar and the Settings modal. Another organisation deploys its own instance. Instance roles: admin (configures the instance, creates teams), member (joins teams, creates shared spaces), guest (only what it is invited to, v2).
- **Space** (Notion teamspaces, Arc Spaces, Figma teams): a set of folders and artefacts with the same members. It has a name, a type (`personal`, `team`, `shared`), a one-line description, a one-letter pixel glyph, pinned artefacts and members with roles. An artefact lives in exactly one space and inherits its access, which can be widened per artefact (guests). The sidebar, palette and pickers show only the spaces you belong to; Settings · Teams shows every team to admins.
- **Folders** (Google Drive): any depth, inside one space. A folder has a name and a parent; it carries no access of its own in v1 (the space's applies). A folder with a cover document and a tasks database is how a "project" is made, with no separate project concept.
- **Stable id**: every artefact has an id such as `af_swx7fdbbd4`, shown in Overview with a copy button and used in its URL. Renaming or moving never changes it; agents and links use it.
- **New artefacts** go to Personal, at the root, unless created from inside a space or folder.
- **Favourites are global**: one list at the top of the sidebar, whichever space is selected.
- **Recents** mixes your own opens and edits with what others and agents did, so "where was I" and "what did Claude change overnight" have one answer.

### Sidebar

```text
┌──────────────────────────┐
│ ▣ artefact               │  mark (two stacked pixel sheets) + wordmark, nothing else
│ ┌──────────────────────┐ │
│ │ ⌕ Search or jump  ⌘K │ │  opens the command palette
│ └──────────────────────┘ │
│ ▣ Inbox               3  │  count = unread
│ ◷ Recents                │
│ ≡ Library            25  │
│ FAVOURITES            4  │  first group; the header opens the Favourites page
│ ▤ LifeOS          ●      │  led = someone is in it now
│ ...                      │
│ PERSONAL                 │
│ [P] Personal          4  │
│ TEAMS            EDICIA  │  the organisation's name, once
│ [I] IA                5  │  selected space: its folder tree opens below
│   ⌄ ▭ Adoption        3  │  chevron expands, label opens the folder
│       ▭ Workshops     1  │
│     ▭ Prompts         1  │
│ [Q] Qualité           4  │
│ [P] Produit           2  │
│ SHARED                 + │
│ [F] Forgeron          6  │
│ [C] Couple            3  │
│ [V] Voyage Lisbonne   1  │
│ + New space              │  inline form: name, members, Create / Cancel (creates a shared space)
├──────────────────────────┤  pinned at the bottom
│ ⌁ Connections         4  │  opens Settings on its Connections tab
│ ⚙ Settings            ■  │  opens the Settings modal (■ = update available)
│ Prototype · sample data  │
└──────────────────────────┘
```

Teams are created by admins in Settings · Teams, not from the sidebar; `+ New space` under Shared is for members. The tree shows folders only, under the selected space. The path to the current folder opens by itself; other branches keep their open or closed state.

## 3. Spaces and folders

### 3.1 Space home

Clicking a team, Personal or a shared space opens its **home**: centred (920 px), calm, one column, like a Notion teamspace home.

```text
┌ IA ⋯ ────────────────────────────────────────────────────────── [▭ New folder] [+ New] ┐
│                                                                                       │
│        ┌───┐  TEAM OF EDICIA                                                          │
│        │ I │  IA ⋯                                                                    │
│        └───┘  AI adoption across EDICIA: roadmap, usage, workshops and the prompt…    │
│               ■E ■N ■H ■I 4 members · 5 artefacts · 3 folders · You are admin         │
│        ─────────────────────────────────────────────────────────────────────────      │
│        RECENTLY EDITED                                                                │
│        ┌─────────┐┌─────────┐┌─────────┐┌─────────┐   live mini thumbnails            │
│        │ ● Inès  ││         ││         ││         │                                   │
│        │ thumb   ││ thumb   ││ thumb   ││ thumb   │                                   │
│        │▤ AI wor…││▤ AI ado…││▤ Prompt…││▤ AI usa…│   actor · time                    │
│        └─────────┘└─────────┘└─────────┘└─────────┘                                   │
│        START HERE  Pinned for everyone in IA                                          │
│        ┌──────────────┐┌──────────────┐┌──────────────┐                               │
│        │▤ AI adoption ││▤ AI charter  ││▤ Prompt lib… │   two-line description         │
│        │ Slides [V3] ›││ Site [V2]   ›││ Database[V2]›│                               │
│        └──────────────┘└──────────────┘└──────────────┘                               │
│        CONTENTS  3 folders · 5 artefacts                                  [+ Folder]  │
│        ⌄ ▭ Adoption  [3]                                                     22m      │
│            › ▭ Workshops [1]                                                 22m      │
│              ▤ AI adoption roadmap   Slides                                   5h      │
│          › ▭ Prompts  [1]                                                     9h      │
│            ▤ AI charter              Site                                     2d      │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- **Header**: the glyph in a framed tile, the space type ("Team of EDICIA", "Shared space", "Personal space"), the name with its `⋯` menu, the one-line description, and a meta line (members button that opens the members dialog, artefact and folder counts, your role).
- **Recently edited**: the four last changed artefacts of the space as cards with live thumbnails (the same renderers as the library grid) and who changed them.
- **Start here**: up to three artefacts pinned by the space admins, as tiles with kind, phase and description. Hidden when nothing is pinned.
- **Contents**: the beginning of the folder tree as a compact list: top-level folders with their item count and last change, then the root artefacts. A chevron (or `→`/`←` on the focused row) unfolds a folder in place; clicking the name opens the folder page. The first folder is unfolded by default. `N` adds a folder at the root.

### 3.2 Folder page and the one breadcrumb

Inside a folder there is no space header and no second path in the page: the top bar holds everything.

```text
┌ IA ⋯ / Adoption 3          [Filter this folder] [Last edited ▾] [≡ LIST|▦ GRID] │ [▭ New folder] [+ New] ┐
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ NAME                          KIND          LAST CHANGE       PEOPLE      EDITED                         │
│ ▭ Workshops  1                                                            22m   ⇢                         │
│ ▤ AI adoption roadmap         Slides [V3]   Claude for Hugo   ■N ■H ◆     5h  ☆ ⇢                         │
│ ▤ AI usage at EDICIA          Dashboard     Claude for You    ■H ◆        1d  ★ ⇢                         │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **One breadcrumb**: `Space / Folder / Subfolder` (and `/ Artefact` on a detail), with the item count after the last segment. Each segment opens that folder; `Esc` goes up one folder, then to the space home.
- **Space menu**: hovering the space segment reveals a small `⋯` next to it (always visible on touch, and as a top-bar button on mobile). It opens a menu: **Members** (the members dialog), **Space settings** (the Settings modal on the Teams tab, opened on this space), **Copy link**, **Leave team / Leave space** (an inline confirm in the menu: "Leave IA? You lose access to its 5 artefacts. Your changes stay in their history."; Personal cannot be left). Arrow keys move in the menu, `Esc` closes it.
- **Folder rows** carry only the name with a small count, the last change inside and a move button on hover: no kind label, no repeated item counts.
- **Contents**: folders first, then artefacts (kind, who made the last change, people, edited). List or grid; grid shows folder tiles above live thumbnails. Filter and ordering apply to the current folder.
- **New folder**: an inline row at the top (`N`): name, `Enter` creates, `Esc` cancels. No dialog.
- **Members dialog**: each member with their role (admin, editor, commenter, viewer) and its level, a role picker where you may change it, a note on who manages the space (team: created by the organisation's admins, managed by its team admins; shared: any member invites, the creator is admin; personal: only you), "Add a member" and "Audit". A role change is an audit event.
- **Move to…** (`M` on a focused row, the row's move button, Overview, Access): a picker listing Personal, Teams and Shared with their folder trees; the current place is marked and disabled; a folder cannot go into itself. "Move here" adds a history entry ("Moved from Personal / Health to Couple / Money") to each artefact moved. Moving into another space changes who has access, which the audit records.
- **New space** (sidebar `+`, the mobile sheet, the palette): inline form with a name and member checkboxes; creates a Shared space and opens its home.

## 4. Library

The library is the flat list of every artefact you can open, across spaces. The top bar holds the breadcrumb (`Library 25`), the filter, ordering and layout, and `New`; under it a single row of kind chips.

```text
┌ Library 25                  [Filter artefacts] [Last edited ▾] [≡ LIST|▦ GRID] │ [+ New] ┐
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ [ALL 25] [APP 6] [DATABASE 5 V2] [DASHBOARD 2 V2] [DOC 2 V3] [SLIDES 1 V3] [DIAGRAM 2 V3]… │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ NAME                              KIND      SPACE            PEOPLE     EDITED            │
│ ▤ LifeOS               ● Claude   App       Personal         ◆ 2        2m  ☆ ⇢           │
│ ▤ Lisbon trip                     Doc V3    Voyage Lisbonne  ■ ◆        1h  ★ ⇢           │
│ ...                                                                                       │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- A row: kind icon tile, name, a live marker when someone is in it now ("● Claude Code"), kind with its phase tag when not built, space, a stack of avatars (people square, agents square with a bolt), relative time of the last change with who did it on hover, a star and a move button (shown on hover or focus).
- Rows are 44 px (60 px on mobile, two lines). `J`/`K` move, `Enter` opens, `F` stars, `M` moves.
- **Grid with live thumbnails** (default on mobile): the thumbnail is a render of the artefact as it is now, not a stored image. For an app it is the page in a sandboxed, scaled, non-interactive frame; for the other kinds the kind's static renderer at a small size. Thumbnails are lazy and frozen: no script runs in a grid frame. A server-side snapshot (R2) is the fallback.
- There is no status (draft, in review, live): an artefact is simply in its current state. Grouping by kind or by space is the same list with group headers.

## 5. Recents, favourites, search

**Recents** (Drive's Home, Figma's Recents): "Jump back in" (four last opened, as cards), then a day-grouped stream: `14:02 ▤ LifeOS  Claude Code is changing the water widget  ● live`, `13:40 ▤ Lisbon trip  Camille changed "Day 2"`.

**Favourites**: the starred artefacts in grid (the breadcrumb `Favourites 4` is the only title); the same list heads the sidebar.

**Search and commands** (`⌘K`, Raycast and Linear): one fuzzy field over artefacts (name, kind, space, `af_` id), spaces, folders (by path), navigation, every Settings tab ("Settings: Teams"), the current space's members, settings and link, actions (new artefact, new team, new shared space, new folder in the current folder, connect an MCP client, copy the MCP URL, switch theme) and, on an artefact, its own actions (star, history, move to…, copy id, comment, share). Results show the kind and the location at the right.

## 6. Artefact detail

Opening an artefact replaces the list with the artefact. The breadcrumb keeps the way back (`Couple / Money / Budget 2027`), `Esc` returns to the list with the row focused.

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ← Personal / Health / LifeOS  [APP]           ◆ Claude Code ●     ☆  Share  Open ↗  │  top bar: presence
├────────────────────────────────────────────────────────┬─────────────────────────────┤
│ ◆ 2m · Water widget: weekly chart…  [Desktop|Mobile] url│ Overview History Comments   │
│                                                        │ People Data Access          │
│                 VIEWER (per kind)                      ├─────────────────────────────┤
│                                                        │ TODAY                       │
│   app: the page in a frame (desktop / mobile)          │ ■ ◆ Water widget: weekly…   │
│   doc: rendered rich text, comment marks in margin     │   Claude Code for You 17:18 │
│   slides: thumbnail strip + current slide              │   ┌ water.js       +8 −2 ┐ │
│   sheet: grid + formula bar                            │   │ - export async fun…  │ │
│   database: view tabs (board, calendar, grid, form)    │   │ + export async fun…  │ │
│   dashboard: widget grid of charts                     │   └──────────────────────┘ │
│   whiteboard, diagram, design, design system, site,    │ □ ◆ Streak badge at 04:00   │
│   file: see 6.1                                        │                             │
└────────────────────────────────────────────────────────┴─────────────────────────────┘
```

- **Top bar**: back (mobile), the one breadcrumb `space ⋯ / folders / name`, kind tag, **presence** (avatars of who has it open now; hover says "Camille · viewing", "Claude Code · for You · changing the water widget"), star, Share (opens Access), Open (the artefact's own URL, `…/a/af_swx7fdbbd4/`).
- **Panel** 360 px, tabs in fixed order, numbered `1`–`6`: Overview, History, Comments, People, Data (kinds with a store), Access. Under 1180 px the panel overlays the viewer and is toggled with `I`; on mobile it follows the viewer in the same scroll.

### 6.1 Viewer per kind

Every kind Claude can make, except motion, has sample artefacts in the prototype and a realistic viewer mock, so the whole concept can be seen. Kinds that are not built show a one-line notice with their phase above the viewer.

| Kind | Viewer | Sample in the prototype | Borrowed from | Phase |
|---|---|---|---|---|
| App | the page as it is now in a sandboxed frame with a device toggle (desktop, mobile) and the last change ("2m · Water widget…"); a `[LIVE]` tag while an agent is in it; `Open` gives the real URL | LifeOS, Sport, Finances, Assiette, Journal, CRM | Vercel deployment preview, Claude artifact preview | v1 |
| Site | the app viewer without `db`: a public page in a frame with a device toggle and its public URL, `[PUBLIC]` | AI charter (IA) | Vercel, Claude artifacts | v2 |
| File | the browser's own preview (a PDF page here) with name, type, pages, size and Download | ISO 9001 certificate.pdf (Qualité / Audits) | Drive preview | v2 |
| Database | view tabs over the same records: board by a select field, calendar by a date field, grid, form (a public input view whose responses are rows); tasks is a preset | SMQ processes, Prompt library, Audit calendar, Product roadmap, Release plan | Airtable views, Notion database views, Linear board | v2 |
| Dashboard | grid of widgets (KPI tiles, line, bars, share), each titled and showing its source | AI usage at EDICIA, Instance metrics | Vercel analytics, `@forgeron/ui` dashboard blocks | v2 |
| Document | rendered rich text, headings outline, comment highlights with a margin bubble | Lisbon trip, artefact concept | Notion page, Google Docs comments, Craft | v3 |
| Slides | vertical strip of slide thumbnails, current slide at 16:9, speaker notes below, `←`/`→` step | AI adoption roadmap | Pitch, Keynote | v3 |
| Whiteboard | infinite dotted canvas fitted to the viewer: sticky notes, shapes, arrows, frames; other people's cursors with their name | AI workshop kickoff, Hub information architecture | tldraw, FigJam | v3 |
| Diagram | an SVG graph on a dotted stage: a flowchart with lanes, decisions and labelled edges, or a sequence diagram with lifelines, messages and returns; auto or manual layout, export SVG | Support escalation flow (flowchart), MCP sign-in sequence | `@forgeron/flow`, Mermaid, Whimsical | v3 |
| Design system | tokens (colour swatches with names and values), type scale, components rendered with the system's own CSS | Forgeron UI | Storybook, Figma libraries | v3 |
| Design | a canvas of artboards (HTML mockups in frames) fitted to the viewer, with a selection and the cursors of people in it | Onboarding mockups (Produit / Specs) | Figma | later |
| Sheet | column letters, row numbers, frozen header, formula bar; cells with a formula show a small `fx` marker | Budget 2027 | Google Sheets, Airtable grid | later |

Motion stays in `concept.md` as a later kind but has no chip, sample or viewer in the hub. The viewer never edits by itself in v1: the assistant is the editor (brief: "no visual editor"). The viewer shows, selects (a cell, a slide, a sticky, a node, a frame, a text range) and comments on the selection.

### 6.2 Panel tabs

**Overview**: description; actions (Open, Install for apps, Move to…, Duplicate); details: **ID** (`af_…`, copy button), kind, **location** (space and folder path, each a link), edited (when and by whom: "Claude Code for You"), created, files and collections for apps; capabilities for apps; **recent changes** (an agent at work now with a live led, then the last four history entries) with a link to History.

**History** (Google Docs version history, Notion page history): a timeline grouped by day, newest first. Each entry: avatar, one-line summary, actor ("Nora", "Claude for Hugo", "Majordome for Camille"), time; the newest is marked `[NOW]`. Selecting an entry opens it in place and shows its diff:

- **app files**: a small unified diff per file (file name, `+n −m`, hunk header, context lines, added lines on a green tint with `+`, removed lines on a rose tint with `−`);
- **documents and slides**: the same unified view over paragraphs or slide text;
- **records** (sheet, database, dashboard, whiteboard): a field-change table `Record · Field · Before · After`, before struck through on rose, after on green ("Ticket escalation · status · ~~To write~~ → In review"; "Travel · D7 · ~~1,080~~ → 1,126");
- **moves**: "location: Personal / Health → Couple / Money".

Under the diff, **Restore this state** (not on the newest entry). It asks inline, in the panel: "Restore LifeOS to how it was after this change (Fri 11 Dec 17:20)? A new entry is added on top; the 4 later changes stay in the history." Confirming adds `Restored the state of Fri 11 Dec 17:20 · "…"` by you, selects it, and touches nothing else. No browser dialog, no version numbers. A line at the top recalls the rule and links to the audit.

**Comments** (Figma, Google Docs, Linear): threads anchored to a selection or to the whole artefact. Filters: open, resolved, all. Composer with `@` for people and agents: mentioning an agent ("@Claude rewrite this paragraph") queues work for its next session; when it is done its reply and the change both appear (the reply can point to History).

**People**: who has access, with their role and its level (`concept.md` §8: viewer `view`, commenter `view` + comment, editor `interact`, admin `admin`, owner `owner`; effective role is the highest of the space role and the artefact role) and whether they are here now; the agents that changed it, each with whom it acts for and how many changes. Clients are managed in Connections.

**Data** (kinds with a store): collections with counts, documents, the JSON of the selected document, the rules (first match wins). A led shows the snapshot is live.

**Access**: inherited from the space (type, members with their role), per-artefact guests with a role picker, link sharing (`private` in v1; `link` and `public` in v2), "Move to another space", and for apps the URL and install. Agents get no grant of their own here: a client acts for one member with that member's role. Opens, reads, shares and changes all reach the audit.

## 7. Settings (a modal)

Settings is a modal over the current page, not a page. It opens from the sidebar Settings row (Connections opens it on its tab), from the space menu (Space settings opens the Teams tab on that space), from the palette ("Settings: Teams"), with `G S` or `⌘,` (`G C` Connections, `G U` Audit), and from links `#settings[/<tab>[/<spaceId>]]` and `#connections`, which open it over the page you were on. On mobile it is a full-screen sheet with the tabs as a scrolling strip.

```text
┌───────────────────┬──────────────────────────────────────────────────────────────┐
│ [E] EDICIA        │ Teams                                      [+ New team]   ×  │
│     SETTINGS      │ Teams of the organisation, shared and personal spaces        │
│ ⚙ General       ■ ├──────────────────────────────────────────────────────────────┤
│ ☺ Members         │ /01 → TEAMS OF EDICIA                                      4 │
│ ☺ Teams  ◀        │ [I] IA         AI adoption across…  ■■■+1  5 artefacts Admin › │
│ ⌁ Connections   4 │ [Q] Qualité    Quality management…  ■■■    4 artefacts Editor› │
│ ⛨ Audit           │ [P] Produit    Product roadmap…     ■■■    2 artefacts Editor› │
│ ✦ Model           │ [D] Direction  Steering committee…  ■■     0  Not a member  › │
│ ☼ Appearance      │ Only admins create teams. Each team has its own members…     │
│ ↓ Export          │ /02 → SHARED SPACES                                        3 │
│                   │ /03 → PERSONAL                                             1 │
│ G S  or  ⌘ ,      │                                                              │
└───────────────────┴──────────────────────────────────────────────────────────────┘
```

| Tab | Content |
|---|---|
| General | the organisation (name, glyph; one per instance), software release and update, instance URL, Cloudflare account |
| Members | every person with their teams and instance role (admin, member, guest), Invite |
| Teams | teams of the organisation, then shared and personal spaces; **New team** (admins: name, description, members); a space opens a detail: name, description, members and roles (role pickers, Add a member, Audit), Archive team or Delete space with an inline confirm |
| Connections | MCP server, connected clients, API tokens (New token opens a dialog stacked over the modal), ingestion webhooks (§8) |
| Audit | the append-only list (below) |
| Model | the provider for `sample` and its key |
| Appearance | theme (Forge, Atelier, system), default layout |
| Export | everything with full history, or the audit alone |

**Audit**: one instance-wide, append-only list of **changes** (every history entry of every artefact: change, create, restore, move) and **access events** (open, read through MCP, MCP session, sign-in, OAuth grant, token use, role change, team and space creation, rename, archive, leave, folder creation, link sharing, token created or revoked, client disconnected). Each row: time, actor (person, "agent for person", or token), action tag, description and target, space; a row with an artefact closes the modal and opens its History. Filters: **space**, **person** (matches the actor and the person an agent acted for), **agent** (MCP clients and tokens). Entry points pre-filter it: "Audit" in the members dialog and in a team's detail, "Audit" on a client row in Connections, the link in History. Export as CSV.

## 8. Connections (Settings tab)

MCP server (URL, steps, `claude mcp add`), then **connected clients**: each MCP client or bot, the member it acts on behalf of, its spaces, last activity, `Audit` (opens the audit filtered on it) and Disconnect (inline confirm). Then API tokens (a token acts for its creator; its writes are in the audit under its name) and ingestion webhooks. This is the only place where agents are listed as such.

## 9. Inbox

Linear's inbox: list on the left, the item on the right, keyboard to triage.

```text
┌ Inbox  [ALL 6] [MENTIONS 2] [COMMENTS 2] [QUESTIONS 1] ───────────┬──────────────────────────────────┐
│ ● ■ Camille mentioned you in Lisbon trip           2h  MENTION   │ Camille mentioned you            │
│ ● ◆ Claude Code replied in LifeOS                  2h  COMMENT   │ ▤ Lisbon trip · Voyage Lisbonne  │
│   ■ Hugo commented on AI adoption roadmap          5h  COMMENT   │ "take the tram 28 before 9"      │
│ ● ◆ Claude asks: which budget for Lisbon?          1d  QUESTION  │ thread…                          │
│   ⚠ Job categorize-transactions failed            23h  SYSTEM    │ [Reply in Lisbon trip]           │
└───────────────────────────────────────────────────────────────────┴──────────────────────────────────┘
```

- Kinds: **mention**, **comment** (on an artefact you own or follow, including an agent's reply), **question** (an agent asks something; it keeps working and the answer reaches its next step), **system** (update available, a job failed). No approvals: nothing waits for a human to be applied.
- Keys: `J`/`K` move, `Enter` open, `U` read/unread.
- Notifications: the sidebar count and the mobile bar dot; push through the PWA for mentions and questions (configurable per space).

## 10. Multiplayer surfaces

- **Presence avatars** in the artefact top bar and as live markers in lists. People are filled squares with initials, agents outlined squares with a bolt; the name and whom an agent acts for are always written on hover and in People, so colour never carries the meaning.
- **Cursors** inside viewers that have a surface (whiteboard, slides, app preview): name label next to the pointer, steps instead of glides, none with reduced motion. Agents have a cursor too when they act on a selection ("Claude · moving 3 notes").
- **Comments and mentions** as in 6.2; a mention notifies the person (Inbox) or queues work for the agent.
- **Activity** per artefact in Overview and History, globally in Recents and the audit; agents and people in one stream.

## 11. Mobile (PWA)

```text
┌──────────────────────────┐   ┌──────────────────────────┐
│ ▣ IA         ⋯  ▭  +  ⌘  │   │ ← Adoption 3  ⋯  ▭  +  ⌘ │  one header row; ⋯ = space menu
│ [P Personal][I IA][Q …]  │   │ [P Personal][I IA][Q …]  │
│ ┌─┐ TEAM OF EDICIA       │   │ [Last edited ▾] [≡|▦]    │
│ │I│ IA ⋯                 │   │ [Filter this folder    ] │
│ └─┘ AI adoption across…  │   │ ┌──────────┐             │
│ RECENTLY EDITED  → swipe │   │ │▭ Workshop│             │
│ ┌────────┐┌────         │   │ └──────────┘             │
│ START HERE (one column)  │   │ [thumb]  [thumb]         │
├──────────────────────────┤   ├──────────────────────────┤
│ ◷    ▭     ≡    ▣3   ☰   │   │ ◷    ▭     ≡    ▣3   ☰   │
└──────────────────────────┘   └──────────────────────────┘
```

- Bottom bar: Recents, Spaces, Library, Inbox (count dot), More. More opens a sheet with Favourites, the spaces grouped as Personal, Teams and Shared, New space, Connections and Settings (both open the Settings sheet), search and theme.
- A space page starts with a row of space chips (and `+ New space`), then the space home or the folder contents. On a folder the back arrow goes up one folder; the filter, ordering and layout sit in one row under the chips because the top bar is too narrow.
- Space home on mobile: recently edited cards scroll sideways, Start here is one column, tree rows are 52 px.
- Settings is a full-screen sheet: organisation and close button on top, tabs as a horizontal strip, the tab's content below.
- Every target is at least 44 px; chips are 44 px high; rows are 60 px with two lines; row move buttons are always visible.
- The detail stacks: top bar with presence, the viewer at a fixed height (about 56 % of the screen), then the panel tabs in the same scroll; History diffs wrap their lines.

## 12. What we borrowed, from whom

| Pattern | Source | Where in artefact |
|---|---|---|
| Sidebar, list rows that open a detail, `J`/`K`, `G` then a letter, display options per view | Linear | shell, library, every list |
| Inbox as list + item, `U` read | Linear Inbox | Inbox |
| Teamspaces in the sidebar, teamspace home (description, pinned pages, tree), private space per member | Notion | Personal, Teams and Shared spaces, space home |
| Settings as a modal with a tab column, workspace members and teams inside | Notion, Linear | Settings modal |
| Folders, breadcrumbs, "Move to" picker, list or grid of a folder, stable file ids | Google Drive | spaces as drives, folders, move, `af_` ids |
| Version history as a timeline of edits by person, restore as a new state | Google Docs, Notion page history | History tab, restore |
| Audit log filterable by user and workspace, exportable | Notion and Slack audit logs, Cloudflare audit logs | Settings · Audit |
| Product-type icons on files, grid of thumbnails | Figma file browser | kind icons, grid |
| Many views of one table: grid, kanban, calendar, form | Airtable, Notion | database viewer |
| Favourites shared across spaces, switch with `Ctrl+1…` | Arc (and Dia) | global favourites, `⌃1…9` |
| Live preview per deployment, floating bottom bar on mobile | Vercel | app viewer, thumbnails, mobile bar |
| Root search mixing commands and items | Raycast | command palette |
| Cursors with names, follow a user's viewport | tldraw | whiteboard viewer |
| Artifacts as one HTML page with capabilities and preview | Claude artifacts | apps |
| Rich text static renderer, whiteboard stickies, canvas engine, cursor presence, dashboard and record blocks | Forgeron (`@forgeron/richtext`, `draw`, `canvas`, `flow`, `ui` blocks) | viewers, presence |

## 13. Routes of the prototype

```text
#recents                      #favourites
#library                      #inbox[/<itemId>]
#space/<id>                   the space home
#space/<id>/<folderId>        a folder
#a/<id>[/<tab>]               tab: overview history comments people data access
#settings[/<tab>[/<spaceId>]] opens the Settings modal over the current page (tabs: general members teams connections audit model appearance export)
#connections                  opens Settings on Connections
```

Keys: `⌘K` palette · `G I` inbox · `G R` recents · `G F` favourites · `G L` library · `G S` or `⌘,` settings · `G C` connections · `G U` audit · `⌃1`–`⌃9` spaces in sidebar order · `J`/`K` move · `Enter` open · `→`/`←` unfold or fold a folder on the space home · `Esc` back, up one folder, close · `N` new folder (in a space) · `M` move to… · `1`–`6` panel tabs (`2` History) · `F` star · `V` list/grid · `I` details panel · `T` theme · `?` shortcuts.

Sample data: the instance is the organisation EDICIA. Spaces: Personal (Health, Freelance); teams IA (Adoption / Workshops, Prompts), Qualité (Processes, Audits), Produit (Specs) and Direction (you are not a member; visible to admins in Settings); shared spaces Forgeron (artefact / Design, with Hugo), Couple (Money, Kitchen) and Voyage Lisbonne (Tickets). 25 artefacts cover every kind but motion. Four connected clients (Claude and Claude Code for You, Claude on iOS for You, Majordome for Camille); about 130 audit events. Everything is in memory; only the theme, layout and ordering are kept in `localStorage`.

## Sources

- Linear: [Display options](https://linear.app/docs/display-options), [Inbox](https://linear.app/docs/inbox)
- Notion: teamspaces, page history and the workspace audit log (product help pages, not linked here); [When to use each type of database view](https://www.notion.com/guides/when-to-use-each-type-of-database-view)
- Google Drive: [New homepage view](https://workspaceupdates.googleblog.com/2023/11/introducing-new-homepage-view-in-google-drive.html); Google Docs version history
- Figma: [Tour the file browser](https://help.figma.com/hc/en-us/articles/30926159906967-FD4B-Tour-the-file-browser-and-customize-your-profile)
- Airtable: [Views overview](https://support.airtable.com/docs/views-overview)
- Arc: [How to use Spaces in Arc](https://allthings.how/how-to-use-spaces-in-arc-browser/)
- Vercel: [Dashboard navigation redesign](https://vercel.com/changelog/dashboard-navigation-redesign-rollout)
- Claude: [Explore artifacts](https://claude.com/blog/explore-artifacts)
- tldraw: [Collaboration](https://tldraw.dev/sdk-features/collaboration)
- Forgeron: `stackforge/packages/{richtext,canvas,draw,flow}/README.md`, `ui/packages/ui/src/blocks/` (navigation, records, views, dashboard, conversation, editor cursor presence)
- Mobbin pages for these products are behind sign-in and were not used.
