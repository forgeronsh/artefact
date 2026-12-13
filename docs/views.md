# artefact: views of the hub

> Status: design (December 13, 2026). Derives from [`brief.md`](brief.md). Prototype: [`prototype/hub/index.html`](../prototype/hub/index.html), screenshots in `prototype/hub/shots/`.
> [`concept.md`](concept.md) wins on concepts (artefact, kind, space, folder, role, phases); this document follows it and only adds how the hub shows them.

The hub is where people find, open, review and share their artefacts, and where they see and steer the agents that work on them. v1 builds only **apps**; the other kinds are designed here so the hub does not have to be reshaped when they arrive. Phases follow `concept.md` §5: **v1** app; **v2** site, file, database, dashboard; **v3** document, slides, whiteboard, diagram, design-system; **later** design, sheet, motion. A form is a view of a database collection and tasks is a database preset, not kinds. A kind that is not built carries its phase as a bracket tag (`[V2]`, `[V3]`, `[LATER]`) wherever it appears.

## 1. Principles

1. **One library of heterogeneous items.** An artefact is the unit: it has a kind, a space, versions, comments, people and agents, data and access. Every list, card, panel and command treats every kind the same way; only the viewer changes. (Google Drive, Figma file browser, Claude artifacts.)
2. **Linear's shell.** Sidebar, top bar with breadcrumbs, list rows 44 px high, keyboard first, a detail that keeps the list one `Esc` away. Display options (layout, grouping, ordering, properties) belong to the view, not to the page. (Linear display options.)
3. **The viewer is the page.** Opening an artefact gives the viewer most of the width and a side panel of fixed tabs for everything around it (versions, comments, people and agents, data, access). The panel is the same for every kind. (Figma, Pitch's bubble bar, Google Docs.)
4. **Agents are people too, but marked.** An agent appears where a person appears (presence, versions, comments, activity), always with its kind written ("Claude · agent") and a square-with-bolt avatar, never only a colour. What an agent does right now is visible from anywhere (Agents, the artefact's top bar). What it wants to do that needs a human is in one inbox.
5. **Forgeron's language.** Near black with film grain, Forge Sans pixel type for marks and numbers, Silkscreen bracket tags (`[LIVE]`, `[V2]`), Geist for text, square corners, a neutral accent (off-white `#ededed` in Forge, `#111` in Atelier). No orange anywhere: status colours are the only colours (green ok, amber waiting, rose error), and they always come with a word.

## 2. Information architecture

```text
instance (one deploy, one owner)
├── spaces              Perso · Couple · EDICIA · Forgeron     who: members (people) + allowed agents
│   └── artefacts       kind · status · versions · comments · data · access
├── library             every artefact you can open, across spaces
├── recents             what you or your agents touched, by day
├── favourites          your stars, shared across spaces (Arc favourites)
├── agents              connected agents · live sessions · history
├── inbox               approvals · mentions · comments · agent questions
├── connections         MCP server · API tokens · ingestion webhooks
└── settings            instance · spaces · model · appearance · data
```

- **Space** (Arc Spaces, Craft spaces, Figma teams): a group of artefacts with the same members and the same agents allowed. It has a name, a one-letter pixel glyph and members. An artefact lives in exactly one space and inherits its access, which can be narrowed or widened per artefact. A person can be in several spaces; Perso has only the owner. Spaces are a filter of the library, not a separate place: `Library` shows all spaces, a space in the sidebar is `Library` scoped to it with its members in the header.
- **Folders: schema only in v1** (`concept.md` §6). Kind, space, status, favourites and search cover a personal library of tens to a few hundred artefacts. When folders ship they sit under a space in the sidebar; a folder with a cover artefact (a document or dashboard) and a tasks database is how a "project" is made, with no separate project concept. Moving an artefact between spaces is an admin action.
- **Favourites are global**, like Arc favourites: one list, shown in the sidebar under the navigation, whichever space is selected.
- **Recents** mixes your own opens and edits with what agents did on your behalf, so "where was I" and "what did Claude change overnight" have one answer.

### Sidebar

```text
┌──────────────────────────┐
│ ⚡ artefact      [home]   │  mark (pixel bolt, no frame) + instance
│ ┌──────────────────────┐ │
│ │ ⌕ Search or jump  ⌘K │ │  opens the command palette
│ └──────────────────────┘ │
│ ▣ Inbox               3  │  count = unread; approvals first
│ ◷ Recents                │
│ ☆ Favourites          4  │
│ ≡ Library            17  │
│ ◇ Agents           ● 2   │  pulsing led = live sessions
│ SPACES                 + │
│ [P] Perso             6  │
│ [C] Couple            4  │
│ [E] EDICIA            4  │
│ [F] Forgeron          3  │
│ FAVOURITES               │
│ ▤ LifeOS          ●      │  led = an agent is in it now
│ ▤ Budget 2027            │
│ ...                      │
├──────────────────────────┤
│ ⌁ Connections  ⚙ Settings│  compact footer row
│ v0.4.2 · update  ☼       │
│ Prototype · sample data  │  marked once
└──────────────────────────┘
```

## 3. Library

The library is one view with display options, as in Linear: **layout** (list, grid, board), **filter** (kind chips, space from the sidebar, a text filter), **ordering** (last edited, name, kind, created), and the choice is remembered per scope.

### 3.1 List (default on desktop)

```text
┌ Library  17 ─────────────────────────────────────────────────────────────────────┐
│ [ALL 16] [APP 6] [DATABASE 2 V2] [DASHBOARD 2 V2] [DOC 2 V3] [SLIDES 1 V3] ...    │
│                                       Filter…   Sort: Last edited ▾  [≡|▦|▥]       │
├──────────────────────────────────────────────────────────────────────────────────┤
│ NAME                              KIND      SPACE      PEOPLE     EDITED          │
│ ▤ LifeOS               ● Claude   App       Perso      ■ ◆        2m  ☆           │
│ ▤ Lisbon trip                     Doc V3    Couple     ■ ■        1h  ★           │
│ ▤ AI adoption roadmap             Slides    EDICIA     ■ ■ ■ ◆    3h              │
│ ...                                                                               │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- A row: kind icon tile, name, a live marker when an agent or a person is in it now ("● Claude"), kind (with its phase tag when not built), space glyph and name, a stack of up to three avatars (people square, agents square with a bolt), relative time of the last edit with who did it on hover, a star.
- Rows are 44 px (60 px on mobile, two lines). `J`/`K` move, `Enter` opens, `F` stars, `X` selects for bulk actions (move to space, star, archive), as in Linear.

### 3.2 Grid with live thumbnails (default on mobile for Favourites and Recents' "jump back in")

```text
┌────────────────────┐ ┌────────────────────┐ ┌────────────────────┐
│ ┌────────────────┐ │ │ ┌────────────────┐ │ │ ┌────────────────┐ │
│ │ live render of │ │ │ │ ▬▬▬▬           │ │ │ │  ▭  ▭  ▭       │ │
│ │ the current    │ │ │ │ ▬▬▬▬▬▬▬▬       │ │ │ │  ▭  ▭          │ │
│ │ version        │ │ │ │ ▬▬▬▬▬▬         │ │ │ │     ▭          │ │
│ └────────────────┘ │ │ └────────────────┘ │ │ └────────────────┘ │
│ ▤ LifeOS     ● ☆   │ │ ▤ Lisbon trip   ★  │ │ ▤ SMQ processes    │
│ App · Perso · 2m   │ │ Doc · Couple · 1h  │ │ Database · EDICIA  │
└────────────────────┘ └────────────────────┘ └────────────────────┘
```

- The thumbnail is a **render of the current version**, not a stored image (Figma's grid thumbnails, Vercel's deployment previews, Claude's artifacts gallery). For an app it is the page itself in a sandboxed, scaled, non-interactive frame; for the other kinds it is the kind's own static renderer at a small size (`@forgeron/richtext`'s `toHtml`, `@forgeron/draw`'s `exportSvg`, the first slide, the first rows of a sheet, the first view of a database). A server-side snapshot (R2) is the fallback when a render is too heavy or the client is offline.
- Thumbnails are lazy (in view only) and frozen: no script runs in a grid frame, no subscription is opened. Live data starts when the artefact is opened.

### 3.3 Board by status

```text
DRAFT 3              IN REVIEW 2           LIVE 12
┌──────────────┐     ┌──────────────┐      ┌──────────────┐
│ ▤ CRM        │     │ ▤ LifeOS v15 │      │ ▤ Sport      │
│ App · Perso  │     │ waits for you│      │ App · Perso  │
└──────────────┘     └──────────────┘      └──────────────┘
```

Status is a property of every artefact: **draft** (never published), **in review** (an agent proposed a version that waits for an approval), **live** (a published version is current), **archived** (hidden by default). Board groups by status; grouping by kind or by space is the same component with another property (Linear's grouping, Airtable's kanban stacked by a field).

### 3.4 By kind

Kind chips filter; grouping by kind (list with group headers) answers "show me all my slides". Each chip shows its count and its phase tag when the kind is not built, so the concept is visible in v1 without promising a date. Site, file, diagram, design-system, design and motion get chips when the first artefact of that kind exists.

## 4. Recents, favourites, search

**Recents** (Drive's Home, Pitch's workspace dashboard, Figma's Recents):

```text
┌ Recents ──────────────────────────────────────────────────────────┐
│ JUMP BACK IN                                                      │
│ [thumb] [thumb] [thumb] [thumb]           4 last opened           │
│ TODAY                                                             │
│ 14:02  ▤ LifeOS         Claude is editing the v15 draft   ● live  │
│ 13:40  ▤ Lisbon trip    Camille commented "Book the tram…"        │
│ 11:15  ▤ Budget 2027    You edited 3 cells                        │
│ YESTERDAY                                                         │
│ ...                                                               │
└───────────────────────────────────────────────────────────────────┘
```

**Favourites**: the starred artefacts in grid, drag to reorder; the same list in the sidebar.

**Search and commands** (`⌘K`, Raycast and Linear): one fuzzy field over artefacts (name, kind, space), navigation, actions (new artefact, approve the first pending request, copy the MCP URL, switch theme) and, on an artefact, its own actions (star, open, versions, comment). Results show the kind and the space at the right. Typing a kind name ("slides") filters by kind.

## 5. Artefact detail

Opening an artefact replaces the list with the artefact. The breadcrumb keeps the way back (`Couple / Lisbon trip`), `Esc` returns to the list with the row focused.

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ← Couple / Lisbon trip  [DOC] [V3]  v7        ■E ■C ◆Claude  +1    ☆  Share  Open ↗ │  top bar: presence
├────────────────────────────────────────────────────────┬─────────────────────────────┤
│                                                        │ Overview Versions Comments  │
│                                                        │ People & agents Data Access │
│                 VIEWER (per kind)                      ├─────────────────────────────┤
│                                                        │                             │
│   app: the page in a frame (desktop / mobile)          │   tab content               │
│   doc: rendered rich text, comment marks in margin     │                             │
│   slides: thumbnail strip + current slide              │                             │
│   sheet: grid + formula bar                            │                             │
│   database: view tabs (board, calendar, grid, form)    │                             │
│   dashboard: widget grid of charts                     │                             │
│   whiteboard: canvas, stickies, arrows, cursors        │                             │
│                                                        │                             │
└────────────────────────────────────────────────────────┴─────────────────────────────┘
```

- **Top bar**: back (mobile), breadcrumb `space / name`, kind tag, current version, **presence** (avatars of who has it open now, people then agents; hover says "Camille · viewing", "Claude · editing v15 draft"), star, Share (opens Access), Open (the artefact's own URL in a new tab).
- **Panel** 360 px, tabs in fixed order, numbered `1`–`6`: Overview, Versions, Comments, People & agents, Data (kinds with a store: app, database; dashboards show their data links), Access. Under 1180 px the panel overlays the viewer and is toggled with `I`; on mobile it follows the viewer in the same scroll.

### 5.1 Viewer per kind

| Kind | Viewer | Borrowed from | Phase |
|---|---|---|---|
| App | the published page in a sandboxed frame with a device toggle (desktop, mobile) and the version picker; `Open` gives the real URL | Vercel deployment preview, Claude artifact preview | v1 |
| Database | view tabs over the same records: board by a select field, calendar by a date field, grid, form (a public input view whose responses are rows); timeline, list and gallery later; tasks is a preset (title, status, assignee, due; board by status) | Airtable views, Notion database views, Linear board | v2 |
| Dashboard | grid of widgets (KPI tiles, line, bars), each titled and showing its source (a data link to another artefact's collection) | Vercel analytics, `@forgeron/ui` dashboard blocks | v2 |
| Site, file | site: the app viewer without `db`, public; file: the browser's own preview (PDF, image, video) | Vercel, Drive preview | v2 |
| Document | rendered rich text (`@forgeron/richtext` static renderer), headings outline, comment highlights with a margin bubble | Notion page, Google Docs comments, Craft | v3 |
| Slides | vertical strip of slide thumbnails, current slide at 16:9, speaker notes below, `←`/`→` step | Pitch, Keynote | v3 |
| Whiteboard | infinite dotted canvas (`@forgeron/canvas` + `@forgeron/draw`), fitted to the viewer: sticky notes (amber, green, rose, grey), shapes, arrows bound to items, frames; other people's cursors with their name | tldraw, FigJam | v3 |
| Diagram, design-system | diagram: `@forgeron/flow` graph; design-system: tokens and components pages | Figma, Storybook | v3 |
| Sheet | column letters, row numbers, frozen header, formula bar showing the selected cell's formula; cells with a formula show a small `fx` marker | Google Sheets, Airtable grid | later |
| Design, motion | a static render plus `Open`; their own viewer later | Figma | later |

The viewer never edits by itself in v1: the assistant is the editor (brief: "no visual editor"). The viewer shows, selects (a cell, a slide, a sticky, a text range) and comments on the selection. A selection can be sent to an agent as context ("Ask Claude about this").

### 5.2 Panel tabs

**Overview**: description; details (kind, space, status, current version and who published it, size, created); connected data and jobs for apps; a short activity tail (last five events); actions (Open, Preview, Install for apps, Duplicate, Move to space, Archive with inline confirmation).

**Versions** (Figma version history, the old hub's versions): immutable list, newest first, each with number, label, author (person or agent with its avatar), time, files and lines changed; the draft an agent is writing appears on top as `v15 draft · Claude · writing` with a live led. Actions: preview, compare with current, restore (publishes a copy; inline confirm, never a browser dialog).

**Comments** (Figma, Google Docs, Linear): threads anchored to a selection (a text range, a slide, a cell, a sticky, a point on an app preview) or to the whole artefact. Filters: open, resolved, mine. Composer with `@` for people and agents: mentioning an agent ("@Claude rewrite this paragraph") creates a request the agent picks up in its next session. Resolve, reply, react.

**People & agents**: who has access, with their role and its level (`concept.md` §8: viewer `view`, commenter `view` + comment, editor `interact`, admin `admin`, owner `owner`; effective role is the highest of the space role and the artefact role unless the artefact is restricted) and whether they are here now; agents allowed on this artefact, with their scopes (`read`, `write draft`, `publish`), their state (idle, editing now, waiting for approval) and a link to their live session. Inviting and removing happen in Access; this tab is about who is around.

**Data** (kinds with a store): the artefact's collections in the `ArtefactStore` with counts, documents, the JSON of the selected document, the rules (first match wins). Live: a led shows the snapshot is subscribed.

**Access**: inherited from the space (members with their role, link to the space), per-artefact additions (a guest with a role picker: viewer, commenter, editor, admin), visibility (`private` in v1; `link` and `public` in v2), agent grants (which tokens and MCP clients can read or write it), and for apps the public URL and install.

## 6. Agent surfaces

```text
┌ Agents ─────────────────────────────────────────────────────────────────────────┐
│ LIVE NOW 2                                                                       │
│ ┌──────────────────────────────────────┐ ┌──────────────────────────────────────┐│
│ │ ◆ Claude Code · MacBook     ● 6 min  │ │ ◆ Claude · claude.ai        ● 1 min  ││
│ │ editing LifeOS · v15 draft           │ │ reading Budget 2027                  ││
│ │ ✓ read index.html, day.js            │ │ ✓ data_query budgets (12 docs)       ││
│ │ ✓ files_write day.js (+42 −8)        │ │ … computing the monthly totals       ││
│ │ … artefact_preview 390 and 1280 px   │ │                                      ││
│ │ [Open LifeOS] [Watch] [Stop]         │ │ [Open Budget 2027] [Stop]            ││
│ └──────────────────────────────────────┘ └──────────────────────────────────────┘│
│ WAITING FOR YOU 2 → Inbox                                                        │
│ CONNECTED AGENTS                                                                 │
│ ◆ Claude · claude.ai       OAuth   spaces: all          apps data   2m           │
│ ◆ Claude Code · MacBook    OAuth   spaces: Perso, Forg. apps data   now          │
│ ◆ Majordome (custom bot)   token   spaces: Couple       data:write  1h           │
│ ◆ Claude · iOS             OAuth   spaces: Perso        data        20h          │
│ RECENT SESSIONS                                                                  │
│ ...                                                                              │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- **Connected agents**: every MCP client (OAuth) and every bot that acts through a token, with the spaces it may touch, its scopes, the last call, and Disconnect (inline confirm). "Connect an agent" shows the MCP URL and the three steps.
- **Live sessions**: one card per agent currently working, with the artefact and the verb ("editing LifeOS · v15 draft", "reading Budget 2027"), a streaming step list (MCP tool calls such as `data_query`, `files_write`, `artefact_preview`, `artefact_publish`, each with a short sentence, newest last), elapsed time and actions: open the artefact, watch (opens the artefact with the agent's cursor followed, like tldraw's follow mode), stop (ends the session's token for this artefact). The same information shows as presence on the artefact itself.
- **Approvals**: an agent's action that crosses a line set per space (`artefact_publish`, a write to a shared space, a delete, a new scope) becomes a request in the Inbox; approving needs the admin role on the artefact. The agent's session shows "waiting for approval" and the request links back to it.

## 7. Inbox

Linear's inbox: list on the left, the item on the right, keyboard to triage.

```text
┌ Inbox  [ALL 6] [APPROVALS 2] [MENTIONS 2] [COMMENTS 2] ──────────┬──────────────────────────────────┐
│ ● ◆ Claude Code wants to publish LifeOS v15        6m  APPROVAL  │ Publish LifeOS v15?              │
│ ● ◆ Majordome wants to write 112 rows · Budget     1h  APPROVAL  │ Claude Code · MacBook · 6 min    │
│ ● ■ Camille mentioned you in Lisbon trip           2h  MENTION   │ "Water widget: weekly chart,     │
│   ■ Stéphane commented on AI adoption, slide 3     5h  COMMENT   │  streak badge"                   │
│   ◆ Claude asks: which budget for Lisbon?          1d  QUESTION  │ files: day.js +42 −8, index.html │
│   ...                                                             │ [preview v15]                    │
│                                                                   │ [Approve and publish] [Reject]   │
└───────────────────────────────────────────────────────────────────┴──────────────────────────────────┘
```

- Kinds: **approval** (agent wants to publish, write, delete, widen a scope), **question** (an agent needs an answer to continue), **mention**, **comment** (on an artefact you own or follow), **system** (update available, a job failed).
- Keys: `J`/`K` move, `A` approve, `R` reject (with an optional reason), `U` read/unread, `H` snooze, `Backspace` done. Approving updates the agent session and the artefact live.
- Notifications: the sidebar count and the mobile bar dot; push through the PWA for approvals and mentions only (configurable per space).

## 8. Multiplayer surfaces

- **Presence avatars** in the artefact top bar and as live markers in lists ("● Claude" on a row, a led on a favourite). People are filled squares with initials, agents are outlined squares with a bolt; the name is always written on hover and in People & agents, so colour never carries the meaning (`@forgeron/ui` cursor presence).
- **Cursors** inside viewers that have a surface (whiteboard, slides, app preview): name label next to the pointer, steps instead of glides, none with reduced motion. Agents have a cursor too when they act on a selection ("Claude · moving 3 notes").
- **Comments and mentions** as in 5.2; a mention notifies the person (Inbox) or queues work for the agent.
- **Activity** per artefact in Overview and globally in Recents; agents and people in one stream.
- **Follow**: click an avatar to follow that person's or agent's view (tldraw follow mode).

## 9. Mobile (PWA)

```text
┌──────────────────────────┐   ┌──────────────────────────┐
│ ⚡ Library          ⌘    │   │ ← Lisbon trip   ■ ◆   ☆ │
│ [ALL][APP][DOC]…  ▦ ≡    │   │ ┌──────────────────────┐ │
│ ┌──────────┐┌──────────┐ │   │ │      viewer          │ │
│ │  thumb   ││  thumb   │ │   │ │                      │ │
│ │ LifeOS ● ││ Lisbon   │ │   │ └──────────────────────┘ │
│ └──────────┘└──────────┘ │   │ Overview Versions Comm…  │
│ ...                      │   │ tab content              │
├──────────────────────────┤   │                          │
│ ◷    ≡     ▣3    ◆    ☰  │   │                          │
│ Rec  Lib  Inbox Agents More   └──────────────────────────┘
└──────────────────────────┘
```

- Bottom bar: Recents, Library, Inbox (count dot), Agents, More. More opens a sheet with Favourites, the spaces, Connections, Settings, search and theme.
- Every target is at least 44 px; chips are 44 px high; rows are 60 px with two lines.
- The detail stacks: top bar with presence, the viewer at a fixed height (about 56 % of the screen), then the panel tabs in the same scroll. Approvals can be done from the Inbox with one tap each.

## 10. What we borrowed, from whom

| Pattern | Source | Where in artefact |
|---|---|---|
| Sidebar, list rows that open a detail, `J`/`K`, `G` then a letter, display options per view (layout, grouping, ordering, properties), "show empty groups" | Linear | shell, library, every list |
| Inbox as list + item, `U` read, `H` snooze, priority tab first | Linear Inbox | Inbox, approvals first |
| Teams/drafts/recents/starred sidebar, product-type icons on files, grid of thumbnails | Figma file browser | spaces, kind icons, grid |
| Home with suggestions and filter chips (type, people, modified, location) | Google Drive | Recents, kind chips |
| Many views of one table: grid, gallery, kanban, calendar, timeline, form; view saved per table, personal or collaborative | Airtable | database viewer, library layouts |
| Table, board, gallery, list, calendar, timeline as views of the same pages | Notion | database viewer, library |
| Spaces with their own icon and theme, favourites shared across spaces, switch with `Ctrl+1…` | Arc (and Dia) | spaces, global favourites, `⌃1…4` |
| Spaces, starred visible only to you, All Documents sorted by update | Craft | spaces, favourites, sort |
| Workspace home with recent presentations, slide owner and status in a bubble bar, reactions | Pitch | Recents, slides viewer, comments |
| Live preview per deployment, resizable sidebar, floating bottom bar on mobile, favourites | Vercel | app viewer, thumbnails, mobile bar |
| Root search mixing commands and items, action panel on `⌘K` | Raycast | command palette |
| Cursors with names, follow a user's viewport, presence carries selection | tldraw | whiteboard viewer, follow |
| Artifacts as one HTML page with capabilities, preview and publish, remix, Explore | Claude artifacts | apps, versions, (later) explore |
| Rich text static renderer, whiteboard kinds (sticky amber, green, rose, grey), canvas engine, cursor presence, dashboard and record blocks | Forgeron (`@forgeron/richtext`, `draw`, `canvas`, `flow`, `ui` blocks) | viewers, presence |

## 11. Routes of the prototype

```text
#recents                      #favourites
#library                      #space/<id>          library scoped to a space
#a/<id>[/<tab>]               tab: overview versions comments people data access
#agents[/<sessionId>]         #inbox[/<itemId>]
#connections                  #settings
```

Keys: `⌘K` palette · `G I` inbox · `G R` recents · `G F` favourites · `G L` library · `G A` agents · `G C` connections · `G S` settings · `J`/`K` move · `Enter` open · `Esc` back · `1`–`6` panel tabs · `F` star · `V` list/grid · `A`/`R` approve/reject in Inbox · `T` theme · `?` shortcuts.

## Sources

- Linear: [Display options](https://linear.app/docs/display-options), [Board layout](https://linear.app/docs/board-layout), [Inbox](https://linear.app/docs/inbox)
- Figma: [Tour the file browser](https://help.figma.com/hc/en-us/articles/30926159906967-FD4B-Tour-the-file-browser-and-customize-your-profile)
- Google Drive: [New homepage view](https://workspaceupdates.googleblog.com/2023/11/introducing-new-homepage-view-in-google-drive.html)
- Airtable: [Views overview](https://support.airtable.com/docs/views-overview)
- Notion: [When to use each type of database view](https://www.notion.com/guides/when-to-use-each-type-of-database-view)
- Arc: [How to use Spaces in Arc](https://allthings.how/how-to-use-spaces-in-arc-browser/)
- Craft: [Navigation](https://support.craft.do/en/introduction/navigation.md)
- Pitch: [A new look and new ways to collaborate](https://pitch.com/blog/pitch-product-redesign-collaboration-features)
- Vercel: [Dashboard navigation redesign](https://vercel.com/changelog/dashboard-navigation-redesign-rollout)
- Claude: [Explore artifacts](https://claude.com/blog/explore-artifacts)
- tldraw: [Collaboration](https://tldraw.dev/sdk-features/collaboration)
- Forgeron: `stackforge/packages/{richtext,canvas,draw,flow}/README.md`, `ui/packages/ui/src/blocks/` (navigation, records, views, dashboard, conversation, editor cursor presence, approval)
- Mobbin pages for these products are behind sign-in and were not used.
