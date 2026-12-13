# artefact: white paper

December 13, 2026 · Ely Delva · Working draft

## Summary

artefact is an engine you deploy to your own Cloudflare account in one command. It hosts small HTML apps, the data they keep and the live link between their viewers, and it exposes an MCP server through which an AI assistant builds, edits, previews and operates those apps. A hub, installable on a phone, shows the apps, their versions, their data and who can reach them.

The bet: the most useful software a person owns will soon be written for them, on demand, by an assistant, one small app at a time. What that software needs is not a framework or an app store. It needs a place to live: a host, a database, realtime, an AI key, a way in from the outside, and a contract the assistant already knows how to use.

Three things to remember:

- **The artifact model, owned.** artefact copies the contract of Claude artifacts (an HTML page that asks for capabilities by name: `db`, `room`, `sample`, `user`) so the habits, prompts and skills that already work keep working. It adds what artifacts cannot give: your data on your account, access from outside, scheduled jobs, any MCP client.
- **One Worker, one command.** A single Worker with Durable Objects and R2, deployed with `bunx artefact deploy`. No server to run, no build on the server, no bill beyond Cloudflare's.
- **The assistant is the editor.** There is no visual builder. You talk; the assistant writes files, publishes a version, checks the preview, writes the data. The hub is where you look, approve, roll back and connect.

## The problem

**1. Personal software now gets written in an afternoon, and then has nowhere to live.** LifeOS, the app this project comes from, was built in one day as a Claude artifact: nutrition, sport, sleep, water, a mood journal, habits and goals, tasks, a day log, finances shared with a partner. It works. It is also locked in: the data lives in claude.ai, nothing outside can write to it, it cannot run a job at night, and it can only be operated from one chat product.

**2. The alternatives are heavy or closed.** No-code databases (Airtable, Notion) give a grid and an API but not an app the assistant can freely write. Self-hosted backends (Supabase, Appwrite, PocketBase) give the pieces but leave the hosting, the auth, the realtime, the AI and the assistant integration to assemble. App builders give a hosted app but keep the data.

**3. Assistants need a contract, not a framework.** An assistant writes good HTML and good data operations when the rules are few and stable: where files go, how data is read and written, what to do when a capability is missing. Claude artifacts proved that small contract works. It is not open.

## The thesis

Give each person an engine they own, shaped like artifacts:

- **An app is a folder of files**, mostly one `index.html`, plus a small manifest naming the capabilities it uses. Every publish is an immutable version with its own preview URL.
- **Data is documents with rules**, per app, read and written by the page and by the assistant through the same operations, live on every open page.
- **Capabilities are asked for by name** and may be missing; pages degrade gracefully, exactly as artifacts do.
- **Everything is reachable three ways**: from the page (SDK), from the assistant (MCP), from the outside (HTTP API and ingestion webhooks).
- **The instance is yours**: it runs on your Cloudflare account, updates when you choose, and exports everything.

## What it is not

- Not a multi-tenant platform, a marketplace or a business. One owner first; guests later.
- Not a framework or a build system. Apps are buildless; a project that needs a build pushes its output.
- Not a visual editor or a spreadsheet. The assistant edits; the hub shows and governs.
- Not a native mobile app. The hub and each app install as web apps.
- Not StackForge. StackForge forges a company's internal tools with an SDK of tables and actions; artefact hosts personal HTML apps the way artifacts do. They share a method, a stack and a design language.

## Status

Design. The brief is in [brief.md](brief.md), the layout in [ARCHITECTURE.md](ARCHITECTURE.md), the data in [data-model.md](data-model.md), realtime in [realtime.md](realtime.md), the page contract in [sdk.md](sdk.md), the assistant contract in [mcp.md](mcp.md), installation on phones in [pwa.md](pwa.md), the choices in [decisions/](decisions/). The hub prototype is in `prototype/hub/`. First template: LifeOS, in `templates/lifeos/`.
