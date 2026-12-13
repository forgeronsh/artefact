# Documentation

| Document | What it holds |
| --- | --- |
| [brief.md](brief.md) | The design brief: what v1 must do and will not do. Authoritative. |
| [white-paper.md](white-paper.md) | The problem, the thesis, and what the project will not do. |
| [claude-artifacts-method.md](claude-artifacts-method.md) | How Claude artifacts work, seen from an agent, and what artefact copies. |
| [concept.md](concept.md) | The general model: artefacts, kinds and their catalogue, views, spaces and the folder tree, sharing, multiplayer, agents as principals, history and restore, the kind plugin contract, the phased roadmap. v1 builds the `app` kind only. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | The deployable, the layout of the repository, serving, auth, MCP, jobs, AI, PWA, hosting modes. |
| [data-model.md](data-model.md) | The concepts and their fields (members, spaces, folders, artefacts, history), storage mapping, writes and concurrency, access rules, cross-app sharing, limits, migrations. |
| [realtime.md](realtime.md) | Live snapshots over WebSocket, resume, offline cache, presence and the room, costs. |
| [sdk.md](sdk.md) | The in-page contract: the global, `artefact.json`, each capability, errors. |
| [mcp.md](mcp.md) | The MCP server: tools and resources, seen from the assistant. |
| [decisions/](decisions/) | Decision records (`DEC-NNNN-<slug>.md`), listed below. |

## Decisions

| Record | Decision | Status |
| --- | --- | --- |
| [DEC-0001](decisions/DEC-0001-storage.md) | App data in one SQLite Durable Object per artefact; registry in D1; files in R2 | proposed, amended by DEC-0013 |
| [DEC-0002](decisions/DEC-0002-app-origin-isolation.md) | Each artefact on its own subdomain origin; path mode as fallback | proposed, partly superseded by DEC-0013 (no version or draft hosts) |
| [DEC-0003](decisions/DEC-0003-owner-auth.md) | Passkey for the owner, OAuth 2.1 for MCP, scoped API tokens | proposed |
| [DEC-0004](decisions/DEC-0004-realtime-transport.md) | One hibernatable WebSocket per page to the artefact's Durable Object | proposed |
| [DEC-0005](decisions/DEC-0005-hub-stack.md) | Hub as a React SPA (Vite, `@forgeron/ui`) served by the Worker | proposed |
| [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md) | Artefacts are typed; generic registry and MCP surface from v1 | proposed, partly superseded by DEC-0013 |
| [DEC-0007](decisions/DEC-0007-collaboration-model-per-kind.md) | Three content models: files, records, text (CRDT for text only) | proposed, partly superseded by DEC-0013 |
| [DEC-0008](decisions/DEC-0008-agents-are-principals.md) | Agents are principals bounded by their grantor | proposed, amended by DEC-0013 and DEC-0014 |
| [DEC-0009](decisions/DEC-0009-kinds-are-plugins.md) | Kinds are plugins of two halves built into the instance | proposed |
| [DEC-0010](decisions/DEC-0010-people-and-sharing.md) | Roles reuse the four levels; visibility private, link, public | proposed, amended by DEC-0014 |
| [DEC-0011](decisions/DEC-0011-embeds-and-data-links.md) | Embeds are iframes of the target's origin; data links are export and import grants | proposed, partly superseded by DEC-0013 (no version pins) |
| [DEC-0012](decisions/DEC-0012-renderers-report-health.md) | The open renderer reports health to agents, per change | proposed |
| [DEC-0013](decisions/DEC-0013-change-history-not-versions.md) | One live state and an append-only change history; no versions, drafts, publish or review | accepted (owner decision) |
| [DEC-0014](decisions/DEC-0014-spaces-and-tree.md) | Instance members and admin; personal, organisation and shared spaces; a folder tree; stable artefact ids | accepted (owner decision) |
