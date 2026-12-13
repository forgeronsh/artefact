+++
id = "DEC-0001"
title = "App data lives in one SQLite Durable Object per app; the registry lives in D1"
status = "proposed"
kind = "architecture"
review_if = "an app needs more than about 1 GiB or a few hundred concurrent sockets, or queries across apps become a product feature"
superseded_by = ""
amended_by = ["DEC-0013"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Amended by [DEC-0013](DEC-0013-change-history-not-versions.md)**: there are no versions. The registry keeps no `versions` table; the `ArtefactStore` holds the live file map and the append-only change history (kept, not pruned), and D1 holds a copy of the live file map for serving. Storage choices are otherwise unchanged.

## Context

artefact stores two kinds of state.

1. **App data**: documents in collections, read and written by an app's pages, MCP, the API, hooks and jobs, with live subscriptions, per-document versions, atomic multi-document writes, a change feed to resume sockets, and access rules checked on every read. LifeOS opens 27 subscriptions per page and holds a few thousand documents.
2. **Instance state**: apps, versions, file maps, grants, tokens, sessions, audit, usage. Read by the hub in lists and filters across apps, by the Worker on every page load (cached), by the CLI.

The brief asks for "Durable Objects for state and realtime, R2 for files, D1 only where SQL across apps pays". Two developers maintain it; fewer moving parts win.

## Options

### A. One Durable Object per app with SQLite storage (app data)

- Pros: strongly consistent, single-threaded store per app: versions, `ifVersion` checks and multi-document writes are plain transactions (`transactionSync`), no distributed locking. The same object holds the WebSockets, so a write and its fan-out happen in one place without a pub/sub layer. Storage is local to the object (no network hop per query). Isolation between apps is physical: one app's load or bug cannot touch another's data. Point-in-time recovery is offered for SQLite objects (as documented in 2025, **UNVERIFIED** now).
- Cons: no SQL across apps (the hub cannot `JOIN` two apps' documents; it does not need to). Schema migrations are ours to run (lazily, in the constructor). Inspecting data needs our tools (hub, MCP), not `wrangler d1 execute`. Size per object is bounded (believed 10 GB, **UNVERIFIED**), far above artefact's 1 GiB default cap.

### B. D1 for app data (one database, or one per app)

- Pros: familiar SQL, built-in migrations and Time Travel, inspectable with wrangler, StackForge uses it.
- Cons: realtime still needs a Durable Object per app to hold sockets, so a write goes Worker → D1 → notify DO → fan-out: two systems to keep consistent, and a race between commit and notification that the change feed must paper over. One database for all apps couples apps (size, load, migrations); one database per app needs the Cloudflare API at app creation and a binding per database, which a single Worker cannot add without redeploying (the same problem StackForge D-009 describes). D1 has no interactive transactions (StackForge D-012); `ifVersion` across several documents becomes a batch with guards, doable but clumsier.

### C. Workers KV for app data

- Pros: simple, cheap, global reads.
- Cons: eventually consistent, last write wins, no read-after-write across locations, no queries, no atomic multi-key write. Fails the brief's `onSnapshot` and query needs. Rejected outright.

### D. Registry in a singleton Durable Object instead of D1

- Pros: one storage technology fewer; transactional with nothing else to provision.
- Cons: every request that needs the registry (page loads, token checks, hub lists) serialises through one object in one location; the CLI and operators lose `wrangler d1 execute` and D1's migration tooling and Time Travel; the hub's cross-app lists, filters and audit queries are exactly the "SQL across apps" the brief allows D1 for.

## Decision

- **App data**: option A. One `AppStore` Durable Object per app (`idFromName(appId)`), SQLite storage backend, holding documents, the change feed, subscriptions, leases, jobs and the app log.
- **Registry**: D1, one database `artefact-registry`, for apps, versions, file maps, grants, tokens, sessions, audit and usage.
- **Files**: R2, content-addressed (`files/<sha256>`), plus assets, raw ingests and exports.
- **KV**: only `OAUTH_KV`, because `@cloudflare/workers-oauth-provider` requires it.

## Consequences

- One write path (`AppStore.write`) for pages, MCP, API, hooks and jobs; fan-out happens in the same object right after the commit.
- `packages/core` must implement query matching and ordering that agree with the SQL the store runs, since the page needs them for latency compensation and offline.
- We write and test our own `AppStore` schema migrations (lazy, per object) and a data export/restore, since wrangler does not see inside Durable Objects.
- The hub lists jobs and data counts by calling each app's store by RPC; acceptable for tens of apps, revisit beyond that.
- Deploy provisions three storage resources (D1, R2, KV) besides the Durable Object namespace.
