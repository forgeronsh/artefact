# artefact: views of the hub

> Status: design (December 13, 2026). Derives from [`brief.md`](brief.md). Prototype: [`prototype/hub/index.html`](../prototype/hub/index.html), screenshots in `prototype/hub/shots/`.
> [`concept.md`](concept.md) wins on concepts (artefact, kind, space, folder, role, phases); this document follows it and only adds how the hub shows them.

The hub is where people find, open, comment on and share their artefacts, and where they see what people and agents changed. v1 builds only **apps**; the other kinds are designed here so the hub does not have to be reshaped when they arrive. Phases follow `concept.md` §5: **v1** app; **v2** site, file, database, dashboard; **v3** document, slides, whiteboard, diagram, design-system; **later** design, sheet, motion. A form is a view of a database collection and tasks is a database preset, not kinds. A kind that is not built carries its phase as a bracket tag (`[V2]`, `[V3]`, `[LATER]`) wherever it appears.

## 1. Principles

1. **One library of heterogeneous items.** An artefact is the unit: it has a kind, a stable id, a place (a space and a folder), a history of changes, comments, people, data and access. Every list, card, panel and command treats every kind the same way; only the viewer changes. (Google Drive, Figma file browser, Claude artifacts.)
2. **No versions, a history.** There is nothing to publish, approve or roll back. Every change by a person or an agent applies at once and becomes one entry in the artefact's **History** (who, on behalf of whom, when, a one-line summary, the diff). Safety comes from the audit: every change and access event of the instance is in one append-only list, and any earlier state can be restored, which adds a new entry and deletes nothing. (Google Docs version history, Notion page history, Git log.)
3. **Spaces like Notion, folders like a drive.** Each member has a **Personal** space; the admin sets **Organisation** spaces; members create **Shared** spaces freely. Inside a space, folders and artefacts form a tree with breadcrumbs, as in Google Drive.
4. **Linear's shell.** Sidebar, top bar with breadcrumbs, list rows 44 px high, keyboard first, a detail that keeps the list one `Esc` away. Display options (layout, ordering) belong to the view, not to the page.
5. **The viewer is the page.** Opening an artefact gives the viewer most of the width and a side panel of fixed tabs for everything around it (overview, history, comments, people, data, access). The panel is the same for every kind. (Figma, Pitch, Google Docs.)
6. **Agents act for someone, and say so.** There is no Agents section. An agent is a connected MCP client acting **on behalf of a member**, with that member's role. It appears wherever an actor appears (presence, History, audit, comments, Connections), always written as "Claude Code for You" with a square-with-bolt avatar, never only a colour.
7. **Forgeron's language.** Near black with film grain, Forge Sans pixel type for marks and numbers, Silkscreen bracket tags (`[LIVE]`, `[V2]`), Geist for text, square corners, a neutral accent (off-white `#ededed` in Forge, `#111` in Atelier), the pixel bolt alone as the mark. No orange anywhere: status colours are the only colours (green ok, yellow notice, rose error), always with a word. Diffs use the same tokens: added lines on a 12 % green tint, removed lines on a 12 % rose tint, text in the ink colour.

## 2. Information architecture

```text
instance (one deploy, one admin)
├── spaces
│   ├── Personal         one per member, only them
│   ├── Organisation     set by the admin (EDICIA, Forgeron): members and roles managed by the admin
│   └── Shared           created by any member (Couple, Voyage Lisbonne)
│       └── folders/…/artefacts   a tree; each artefact: kind · af_ id · history · comments · data · access
├── library             every artefact you can open, across spaces, filtered by kind
├── recents             what you or others touched, by day
├── favourites          your stars, shared across spaces (Arc favourites)
├── inbox               mentions · comments · agent questions · system notices
├── connections         MCP server · connected clients · API tokens · ingestion webhooks
└── settings            general (instance, spaces, model, appearance, data) · audit
```

- **Space** (Notion teamspaces, Arc Spaces, Figma teams): a set of folders and artefacts with the same members. It has a name, a type, a one-letter pixel glyph and members with roles. An artefact lives in exactly one space and inherits its access, which can be widened per artefact (guests). Personal has only its member. Organisation spaces are created by the admin, who chooses members and roles; a space admin (Nora in EDICIA) can manage it too. Shared spaces are created from the sidebar (`+ New space`: name, members); the creator is their admin and any member can invite.
- **Folders** (Google Drive): any depth, inside one space. A folder has a name and a parent; it carries no access of its own in v1 (the space's applies). A folder with a cover document and a tasks database is how a "project" is made, with no separate project concept.
- **Stable id**: every artefact has an id such as `af_swx7fdbbd4`, shown in Overview with a copy button and used in its URL. Renaming or moving never changes it; agents and links use it.
- **New artefacts** go to Personal, at the root, unless created from inside a space or folder.
- **Favourites are global**: one list in the sidebar, whichever space is selected.
- **Recents** mixes your own opens and edits with what others and agents did, so "where was I" and "what did Claude change overnight" have one answer.

### Sidebar

```text
┌──────────────────────────┐
│ ⚡ artefact      [home]   │  mark (pixel bolt, no frame) + instance
│ ┌──────────────────────┐ │
│ │ ⌕ Search or jump  ⌘K │ │  opens the command palette
│ └──────────────────────┘ │
│ ▣ Inbox               3  │  count = unread
│ ◷ Recents                │
│ ☆ Favourites          4  │
│ ≡ Library            16  │
│ PERSONAL                 │
│ [P] Personal          4  │
│ ORGANISATION             │
│ [E] EDICIA            4  │  selected space: its folder tree opens below
│   ⌄ ▭ AI adoption     3  │  chevron expands, label opens the folder
│       ▭ Workshops     1  │
│     ▭ Quality         1  │
│ [F] Forgeron          4  │
│ SHARED                 + │
│ [C] Couple            3  │
│ [V] Voyage Lisbonne   1  │
│ + New space              │  inline form: name, members, Create / Cancel
│ FAVOURITES               │
│ ▤ LifeOS          ●      │  led = someone is in it now
│ ...                      │
├──────────────────────────┤  pinned at the bottom
│ ⌁ Connections         4  │  regular nav rows: same icon, height, hover
│ ⚙ Settings            ■  │  and current state as the rows at the top
│ Prototype · sample data  │  small, marked once
└──────────────────────────┘
```

The tree shows folders only, under the selected space (the space of the open folder or artefact). The path to the current folder opens by itself; other branches keep their open or closed state.

## 3. Spaces and folders

A space opens as a drive: header, members, path, toolbar, contents.

```text
┌ EDICIA / AI adoption ─────────────────────────────────── [▭ New folder] [+ New] ┐
│ [E] EDICIA  [ORGANISATION]                                ■E ■N ■H ■I 4 members › │
│     Work: AI adoption and quality processes. Set up by the admin.                │
├──────────────────────────────────────────────────────────────────────────────────┤
│ EDICIA / AI adoption  3                   Filter…   Last edited ▾   [≡ LIST|▦ GRID]│
├──────────────────────────────────────────────────────────────────────────────────┤
│ NAME                          KIND          LAST CHANGE       PEOPLE      EDITED  │
│ ▭ Workshops                   Folder        1 item                        22m   ⇢ │
│ ▤ AI adoption roadmap         Slides [V3]   Claude for Hugo   ■N ■H ◆     5h  ☆ ⇢ │
│ ▤ AI usage at EDICIA          Dashboard     Claude for You    ■H ◆        1d  ★ ⇢ │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- **Header**: glyph, name, type tag (none for Personal), description, and a members button (avatars, count). It opens the **members panel**: each member with their role (admin, editor, commenter, viewer) and its level; a role picker where you may change it; a note saying who manages the space (organisation: the instance admin and the space admin; shared: any member invites, the creator is admin; personal: only you, move an artefact to share it); "Add a member" and "Audit of this space". A role change is an audit event.
- **Path**: `Space / folder / subfolder` in the page and in the top bar breadcrumb; each segment opens that folder. `Esc` goes up one folder.
- **Contents**: folders first (name, item count, last edit inside), then artefacts (kind, who made the last change, people, edited). List or grid; grid shows folder tiles above live thumbnails. Filter and ordering apply to the current folder.
- **New folder**: an inline row at the top (`N`): name, `Enter` creates, `Esc` cancels. No dialog.
- **Move to…** (`M` on a focused row, the row's move button, Overview, Access): a picker dialog listing Personal, Organisation and Shared spaces with their folder trees; the current place is marked and disabled; a folder cannot go into itself. "Move here" moves it and adds a history entry ("Moved from Personal / Health to Couple / Money") to each artefact moved. Moving into another space changes who has access, which the audit records.
- **New space** (sidebar `+`, the mobile sheet, the palette): inline form with a name and member checkboxes; creates a Shared space and opens it.

## 4. Library

The library is the flat list of every artefact you can open, across spaces, with Linear's display options: **layout** (list, grid), **filter** (kind chips, a text filter), **ordering** (last edited, name, kind, created).

```text
┌ Library  16 ─────────────────────────────────────────────────────────────────────┐
│ [ALL 16] [APP 6] [DATABASE 2 V2] [DASHBOARD 2 V2] [DOC 2 V3] [SLIDES 1 V3] ...    │
│                                       Filter…   Sort: Last edited ▾  [≡|▦]         │
├──────────────────────────────────────────────────────────────────────────────────┤
│ NAME                              KIND      SPACE            PEOPLE     EDITED    │
│ ▤ LifeOS               ● Claude   App       Personal         ◆ 2        2m  ☆ ⇢   │
│ ▤ Lisbon trip                     Doc V3    Voyage Lisbonne  ■ ◆        1h  ★ ⇢   │
│ ...                                                                               │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- A row: kind icon tile, name, a live marker when someone is in it now ("● Claude Code"), kind with its phase tag when not built, space, a stack of avatars (people square, agents square with a bolt), relative time of the last change with who did it on hover, a star and a move button (shown on hover or focus).
- Rows are 44 px (60 px on mobile, two lines). `J`/`K` move, `Enter` opens, `F` stars, `M` moves.
- **Grid with live thumbnails** (default on mobile): the thumbnail is a render of the artefact as it is now, not a stored image. For an app it is the page in a sandboxed, scaled, non-interactive frame; for the other kinds the kind's static renderer at a small size. Thumbnails are lazy and frozen: no script runs in a grid frame. A server-side snapshot (R2) is the fallback.
- There is no status (draft, in review, live): an artefact is simply in its current state. Grouping by kind or by space is the same list with group headers.

## 5. Recents, favourites, search

**Recents** (Drive's Home, Figma's Recents): "Jump back in" (four last opened, as cards), then a day-grouped stream: `14:02 ▤ LifeOS  Claude Code is changing the water widget  ● live`, `13:40 ▤ Lisbon trip  Camille changed "Day 2"`.

**Favourites**: the starred artefacts in grid; the same list in the sidebar.

**Search and commands** (`⌘K`, Raycast and Linear): one fuzzy field over artefacts (name, kind, space, `af_` id), spaces, folders (by path), navigation (including Audit), actions (new artefact, new shared space, new folder in the current folder, connect an MCP client, copy the MCP URL, switch theme) and, on an artefact, its own actions (star, history, move to…, copy id, comment, share). Results show the kind and the location at the right.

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
│   whiteboard: canvas, stickies, arrows, cursors        │ □ ◆ Streak badge at 04:00   │
└────────────────────────────────────────────────────────┴─────────────────────────────┘
```

- **Top bar**: back (mobile), breadcrumb `space / folders / name`, kind tag, **presence** (avatars of who has it open now; hover says "Camille · viewing", "Claude Code · for You · changing the water widget"), star, Share (opens Access), Open (the artefact's own URL, `…/a/af_swx7fdbbd4/`).
- **Panel** 360 px, tabs in fixed order, numbered `1`–`6`: Overview, History, Comments, People, Data (kinds with a store), Access. Under 1180 px the panel overlays the viewer and is toggled with `I`; on mobile it follows the viewer in the same scroll.

### 6.1 Viewer per kind

| Kind | Viewer | Borrowed from | Phase |
|---|---|---|---|
| App | the page as it is now in a sandboxed frame with a device toggle (desktop, mobile) and the last change ("2m · Water widget…"); a `[LIVE]` tag while an agent is in it; `Open` gives the real URL | Vercel deployment preview, Claude artifact preview | v1 |
| Database | view tabs over the same records: board by a select field, calendar by a date field, grid, form (a public input view whose responses are rows); tasks is a preset | Airtable views, Notion database views, Linear board | v2 |
| Dashboard | grid of widgets (KPI tiles, line, bars), each titled and showing its source | Vercel analytics, `@forgeron/ui` dashboard blocks | v2 |
| Site, file | site: the app viewer without `db`, public; file: the browser's own preview | Vercel, Drive preview | v2 |
| Document | rendered rich text, headings outline, comment highlights with a margin bubble | Notion page, Google Docs comments, Craft | v3 |
| Slides | vertical strip of slide thumbnails, current slide at 16:9, speaker notes below, `←`/`→` step | Pitch, Keynote | v3 |
| Whiteboard | infinite dotted canvas fitted to the viewer: sticky notes, shapes, arrows, frames; other people's cursors with their name | tldraw, FigJam | v3 |
| Diagram, design-system | diagram: `@forgeron/flow` graph; design-system: tokens and components pages | Figma, Storybook | v3 |
| Sheet | column letters, row numbers, frozen header, formula bar; cells with a formula show a small `fx` marker | Google Sheets, Airtable grid | later |
| Design, motion | a static render plus `Open` | Figma | later |

The viewer never edits by itself in v1: the assistant is the editor (brief: "no visual editor"). The viewer shows, selects (a cell, a slide, a sticky, a text range) and comments on the selection.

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

## 7. Audit (Settings · Audit)

```text
┌ Settings / Audit ────────────────────────────────────────────────────────────────┐
│ [⚙ GENERAL] [⛨ AUDIT]                                                             │
│ Audit 100                     Append-only · every change applies at once and is… │
│ SPACE [All ▾]  PERSON [All ▾]  AGENT [All ▾]               [Clear] [Export CSV]   │
│ TODAY                                                                             │
│ 17:20  ◆ Claude Code for You    [SESSION]  MCP session on Personal       [P] Pers │
│ 17:19  ◆ Claude for You         [READ]     Read Budget 2027 through MCP  [C] Coup │
│ 17:18  ◆ Claude Code for You    [CHANGE]   Water widget… · LifeOS        [P] Pers │
│ 15:50  ⚿ iOS Shortcuts token    [TOKEN]    Wrote 1 doc to lifeos/water   [P] Pers │
│ 09:00  ■ Nora                   [ROLE]     Changed Inès to Commenter     [E] EDIC │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- One instance-wide, append-only list of **changes** (every history entry of every artefact: change, create, restore, move) and **access events** (open, read through MCP, MCP session, sign-in, OAuth grant, token use, role change, space and folder creation, link sharing, token created or revoked, client disconnected).
- Each row: time, actor (person, "agent for person", or token), action tag, description and target, space. A row with an artefact opens its History.
- Filters: **space**, **person** (matches the actor and the person an agent acted for), **agent** (MCP clients and tokens). Entry points pre-filter it: "Audit of this space" in the members panel, "Audit" on a client row in Connections, the link in History. Export as CSV.
- **Settings · General** keeps the instance (software release, URL, Cloudflare account), organisation spaces (the admin creates them and manages members and roles), shared and personal spaces, the model for `sample`, appearance, and data (open the audit, export everything with full history).

## 8. Connections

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
│ ⚡ Personal      ▭  +  ⌘ │   │ ← LifeOS        ◆   ☆  ⌘ │
│ [P Personal][E EDICIA]…+ │   │ ┌──────────────────────┐ │
│ [P] Personal        E ›  │   │ │      viewer          │ │
│ Personal 3   Sort ≡ ▦    │   │ └──────────────────────┘ │
│ ┌──────────┐┌──────────┐ │   │ Overview History Comm…   │
│ │▭ Freelanc││▭ Health  │ │   │ TODAY                    │
│ └──────────┘└──────────┘ │   │ ■ ◆ Water widget…        │
│ [thumb] Journal          │   │   ┌ water.js  +8 −2 ┐    │
├──────────────────────────┤   │                          │
│ ◷    ▭     ≡    ▣3   ☰   │   │                          │
│ Rec Spaces Lib Inbox More│   └──────────────────────────┘
└──────────────────────────┘
```

- Bottom bar: Recents, Spaces, Library, Inbox (count dot), More. More opens a sheet with Favourites, the spaces grouped as Personal, Organisation and Shared, New space, Connections, Settings, search and theme.
- A space page starts with a row of space chips (and `+ New space`, which opens the same inline form in the page), then the header, path and contents.
- Every target is at least 44 px; chips are 44 px high; rows are 60 px with two lines; row move buttons are always visible.
- The detail stacks: top bar with presence, the viewer at a fixed height (about 56 % of the screen), then the panel tabs in the same scroll; History diffs wrap their lines.

## 12. What we borrowed, from whom

| Pattern | Source | Where in artefact |
|---|---|---|
| Sidebar, list rows that open a detail, `J`/`K`, `G` then a letter, display options per view | Linear | shell, library, every list |
| Inbox as list + item, `U` read | Linear Inbox | Inbox |
| Teamspaces in the sidebar, private space per member, pages in a tree | Notion | Personal, Organisation and Shared spaces |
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
#space/<id>[/<folderId>]      a space or one of its folders
#a/<id>[/<tab>]               tab: overview history comments people data access
#connections                  #settings[/audit]
```

Keys: `⌘K` palette · `G I` inbox · `G R` recents · `G F` favourites · `G L` library · `G C` connections · `G S` settings · `G U` audit · `⌃1`–`⌃9` spaces in sidebar order · `J`/`K` move · `Enter` open · `Esc` back, up one folder, close · `N` new folder (in a space) · `M` move to… · `1`–`6` panel tabs (`2` History) · `F` star · `V` list/grid · `I` details panel · `T` theme · `?` shortcuts.

Sample data: spaces Personal (Health, Freelance), EDICIA (AI adoption / Workshops, Quality), Forgeron (artefact / Design), Couple (Money, Kitchen), Voyage Lisbonne (Tickets); four connected clients (Claude and Claude Code for You, Claude on iOS for You, Majordome for Camille); about a hundred audit events. Everything is in memory; only the theme and layout are kept in `localStorage`.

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
