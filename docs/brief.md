# artefact: design brief

> Status: brief for the design phase (December 13, 2026). Every design document derives from it. The general model beyond v1 is in [concept.md](concept.md).

## One sentence

artefact is an engine you deploy to your own Cloudflare account in one command: a place where you keep artefacts (apps first; documents, slides, databases, boards and other kinds later), connect any agent that can work on them through MCP, and, later, work on them with other people. v1 hosts small HTML apps, the data they keep, live updates between their viewers, and an MCP server through which an AI assistant builds, edits, previews and operates those apps.

## Scope: artefacts, apps first

- An **artefact** is a typed thing with a stable id, one live state, its own origin, access, history of changes and comments. It lives in a space (personal, organisation or shared) and a folder tree ([DEC-0014](decisions/DEC-0014-spaces-and-tree.md)). Its **kind** fixes its content format, viewer, agent tools, exports and collaboration model. An app is the kind `app`.
- **v1 builds only the `app` kind**, because it is the priority and the simplest to host. The other kinds (document, slides, database, dashboard, whiteboard, diagram, design system, design, sheet, site, motion, file) are designed in [concept.md](concept.md) and come in phases.
- v1 must already respect the general model where retrofitting would migrate the core: the registry stores artefacts with a kind, every artefact has its own origin, the store and the change history are generic, the MCP tools are named `artefact_*` plus content-model tools, every change is attributed to a person or an agent ([concept.md](concept.md#17-roadmap), DEC-0006 to DEC-0011).

## Where it comes from

- **LifeOS** (ex Forme), a personal super-app built in one day as a Claude artifact: nutrition, sport, sleep, water, journal, habits and goals, tasks, day log, finances with shared spaces. One HTML page, a document database the page reads and Claude writes through tools, capabilities such as `db` and `sample` behind `window.claude.use(name)`. It worked very well, and showed the limits: no external access (no iOS shortcut, no bank CSV, no webhook), data locked in claude.ai, one 1,900-line file, no scheduled jobs, usable only from one chat product.
- **Claude artifacts** are the model to copy, deliberately: an app is mostly one HTML document; it asks for capabilities by name (`db`, `room`, `sample`, `user`, `assets`, `downloads`) and gets `null` when it cannot have one; the assistant writes the page, reads and writes the data, and the page updates live. artefact keeps that contract so the same habits, prompts and skills work, and adds what artifacts lack. Claude's artifact types (Docs, Slides, Sheets, Data, Design, Design System, Whiteboard) are the reference for the later kinds.
- **StackForge / Forgeron** (`forgeronsh/stackforge`) is the method and the stack to reuse: a Bun + moon monorepo, Workers with Hono, D1 and Durable Objects, a manifest as the central piece, a public gateway Worker, MCP as a first-class interface, decisions recorded, `@forgeron/ui` for the interface, and the editors (`richtext`, `canvas`, `draw`, `flow`) that later kinds reuse. artefact is a Forgeron project and much smaller than StackForge: one Worker to deploy, one owner first.

## What it must do (v1)

1. **One-command deploy** to the owner's Cloudflare account (`bunx artefact deploy` or a Deploy to Cloudflare button): Worker, Durable Objects, R2, D1, secrets. Self-hosted, the owner's data never leaves their account.
2. **Apps are HTML artifacts**: an app is a set of files (an `index.html` first, optional other files) with one live state. Every change is applied at once and recorded in a history with its diff; any change can be undone in one call. No versions, drafts or publish step ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)).
3. **Data per app**, document style like the artifact `db` capability (collections and documents, queries, `onSnapshot`), with access rules per path, and the ability for an app to share data with another (the LifeOS cross-app views: tasks derived from sport, global score).
4. **Realtime natively**: every snapshot subscription is live over WebSocket (Durable Objects, hibernation API); presence and ephemeral messages (`room`) for apps several people open.
5. **MCP server** (remote, OAuth) with few, broad tools: artefacts (create, write files, history, restore, move, preview, logs), spaces and folders, data (get, list, query, write), schema and rules, capabilities, templates, plus resources (instructions per artefact) so any MCP client, Claude first, operates the instance in autonomy. Each connected client is an agent principal, and its changes are attributed to it.
6. **HTTP API and ingestion**: tokens with scopes, a webhook/ingestion endpoint per app (iOS shortcuts, smart scale, bank CSV), so data arrives without the assistant.
7. **A hub interface from day one**: the owner's home for their artefacts in spaces and folders, their history, accesses, tokens and previews. Sober, Linear-like layout (rail, sidebar, list rows that open a detail panel, breadcrumbs), Forgeron UI visual language (near black, film grain, pixel type, neutral accent with no orange; light theme Atelier).
8. **Installable as a mobile web app** (PWA): manifest, icons, offline shell, add to home screen; each app can also be installed on its own.
9. **Scheduled jobs**: an app or the assistant schedules work (Cron Triggers, Durable Object alarms), such as the evening report.
10. **AI inside apps**: the `sample` capability, routed to the owner's model key (Anthropic API) or Workers AI.

## What it will not do in v1

- No kind other than `app`. No guests, sharing, comments or approvals yet (designed in [concept.md](concept.md), v2).
- No multi-tenant SaaS, no billing, no marketplace. One owner, invited guests later.
- No build step on the server: apps are buildless HTML, ES modules and CDN libraries; a project that needs a build pushes its bundle.
- No visual editor and no grid editor: the assistant is the editor, the hub shows and manages.
- No native mobile app: the PWA is the mobile app.

## Principles

- Copy Claude artifacts where they work; diverge only with a recorded decision.
- Few concepts: instance, member, space, folder, artefact, kind, change, file, collection, document, rule, capability, principal, token, job.
- Keep it simple: one Worker, Durable Objects for state and realtime, R2 for files, D1 only where SQL across artefacts pays. Each later phase adds at most one new engine.
- Everything an artefact or an agent can do goes through one contract, read by the Worker, the SDK, the MCP tools and the hub.
