# artefact: white paper

December 13, 2026 · Ely Delva · Working draft

## Summary

artefact is an engine you deploy to your own Cloudflare account in one command. It is a place where you keep artefacts, connect any agent that can work on them, and work on them with other people. An artefact has a kind: an app, a document, a slide deck, a database, a whiteboard, a dashboard. The first version does apps only: it hosts small HTML apps, the data they keep and the live link between their viewers, and exposes an MCP server through which an AI assistant builds, edits, previews and operates them. A hub, installable on a phone, shows the artefacts in their spaces and folders, their history of changes, their data and who can reach them.

The bet: more and more of what a person owns (their tools, their notes, their decks, their trackers) will be made with agents, one artefact at a time. What that work needs is not one more app. It needs a place to live: a host, a store, realtime, an AI key, a way in from the outside, people to share with, and a contract that any agent already knows how to use.

Three things to remember:

- **The artifact model, owned and widened.** artefact copies the contract of Claude artifacts (an HTML page that asks for capabilities by name: `db`, `room`, `sample`, `user`; typed artefacts with a viewer and content agents write) so the habits, prompts and skills that already work keep working. It adds what artifacts cannot give: your data on your account, access from outside, scheduled jobs, any MCP client.
- **Agents are principals.** Every connected agent has its own identity, a role no higher than the person it acts for, a visible presence, and its name on every change it makes. Risky actions wait for a person.
- **One Worker, one command, apps first.** A single Worker with Durable Objects and R2. Kinds are added one at a time, each reusing an engine that exists where it can ([concept.md](concept.md)).

## The problem

**1. Things now get made in an afternoon, and then have nowhere to live.** LifeOS, the app this project comes from, was built in one day as a Claude artifact: nutrition, sport, sleep, water, a mood journal, habits and goals, tasks, a day log, finances shared with a partner. It works. It is also locked in: the data lives in claude.ai, nothing outside can write to it, it cannot run a job at night, and it can only be operated from one chat product. The same is true of the decks, documents and boards agents now produce.

**2. The alternatives are heavy, closed or split.** No-code databases (Airtable, Notion) give a grid and an API but not an app the assistant can freely write. Self-hosted backends (Supabase, Appwrite, PocketBase) give the pieces but leave hosting, auth, realtime, AI and the assistant integration to assemble. Office suites keep documents, decks and sheets in separate products with their own sharing and no common way for agents to work on them.

**3. Agents need a contract, not a framework.** An agent writes good HTML and good data operations when the rules are few and stable: where files go, how data is read and written, what to do when a capability is missing. Claude artifacts proved that small contract works. It is not open, and it does not let several agents and people work on the same thing with clear attribution.

## The thesis

Give each person an engine they own, shaped like artifacts:

- **An artefact is typed.** Its kind fixes its content format, its viewer, the tools agents use on it, its exports and how concurrent edits merge. Three content models cover every kind: files, records with per-record concurrency checks, and a CRDT for rich text. Each has one live state and an append-only history of changes; there are no versions.
- **An app is a folder of files**, mostly one `index.html`, plus a small manifest naming the capabilities it uses. Every change is live at once and recorded with its diff, and can be undone in one call.
- **Data is documents with rules**, read and written by pages, agents and the outside world through the same operations, live on every open page.
- **Everything is reachable three ways**: from the page (SDK), from agents (MCP), from the outside (HTTP API and ingestion webhooks).
- **Agents and people work side by side**: roles, presence, comments and history treat them the same way, with agents always marked.
- **The instance is yours**: it runs on your Cloudflare account, updates when you choose, and exports everything.

## What it is not

- Not a multi-tenant platform, a marketplace or a business. One owner, invited guests later.
- Not a framework or a build system. Apps are buildless; a project that needs a build pushes its output.
- Not an office suite rebuilt. Each kind is as small as its job; apps come first, the rest when the engine for it exists.
- Not a native mobile app. The hub and each artefact install as web apps.
- Not StackForge. StackForge forges a company's internal tools with an SDK of tables and actions; artefact hosts personal artefacts the way artifacts do. They share a method, a stack, a design language and editors.

## Status

Design. The brief is in [brief.md](brief.md), the general model and roadmap in [concept.md](concept.md), the layout in [ARCHITECTURE.md](ARCHITECTURE.md), the data in [data-model.md](data-model.md), realtime in [realtime.md](realtime.md), the page contract in [sdk.md](sdk.md), the agent contract in [mcp.md](mcp.md), installation on phones in [pwa.md](pwa.md), the choices in [decisions/](decisions/). The hub prototype is in `prototype/hub/`. First template: LifeOS, in `templates/lifeos/`.
