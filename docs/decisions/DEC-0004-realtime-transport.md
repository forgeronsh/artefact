+++
id = "DEC-0004"
title = "Realtime is one hibernatable WebSocket per page to the app's Durable Object, multiplexing subscriptions, writes and the room"
status = "proposed"
kind = "architecture"
review_if = "an app needs thousands of concurrent viewers, or WebSockets are blocked on a target network"
superseded_by = ""
amended_by = []
+++

- **Date**: 13/12/2026 · **Status**: Proposed

## Context

Every `onSnapshot` must be live, writes from MCP must reach open pages, and `room` needs presence and ephemeral messages. LifeOS opens 27 subscriptions per page. Pages may stay open for days (a wall tablet, a phone tab), so idle cost matters. App data lives in one `AppStore` Durable Object per app (DEC-0001).

## Options

### A. WebSocket to the `AppStore`, Hibernation API, one socket per page

- Pros: the object that commits a write holds the sockets, so fan-out is a loop after the commit, no pub/sub layer. Hibernation removes duration cost for idle sockets; `setWebSocketAutoResponse` answers pings without waking the object. Bidirectional: writes, acks and room messages share the socket. One socket per page keeps connection count low and ordering simple.
- Cons: subscriptions must survive hibernation (kept in SQLite, not in memory); attachment size is 16 KiB and received WebSocket messages up to 32 MiB (both checked in the [research note](../research/holding-artefacts.md) §4.1); the outgoing limit is not stated, so large snapshots are still chunked; a network that blocks WebSockets needs a fallback.

### B. Server-sent events from the `AppStore`, writes over HTTP

- Pros: plain HTTP, works through more proxies; simple in the browser.
- Cons: an SSE stream is an open request that keeps the Durable Object awake (no hibernation for HTTP streams, as far as documented, **UNVERIFIED**), so idle pages cost duration; writes and room messages need separate requests; one stream per page still.

### C. Polling

- Pros: simplest, no long-lived connection.
- Cons: latency of the polling interval, wasted requests for idle pages, no presence. Kept only as the fallback when a socket cannot open (the artifact runtime does the same, about 30 s).

### D. A separate pub/sub layer (Queues, a broker DO, or a third-party service)

- Pros: decouples writes from fan-out; scales to many viewers.
- Cons: a second system, a second hop, ordering and exactly-once questions; not needed for one owner and a handful of devices.

### E. One socket per subscription

- Pros: trivially simple server.
- Cons: 27 sockets for LifeOS per page, multiplied by devices; connection limits and handshake cost. Rejected.

## Decision

Option A. The SDK opens `wss://<app>.<base>/_artefact/ws`; the Worker authenticates and forwards to the `AppStore`, which accepts with `ctx.acceptWebSocket` and tags. Subscriptions (document or query) are stored in the store's `subscriptions` table; resume uses a store-wide `seq` from the change feed; the room lives on the same socket. Polling (`/_artefact/snap`, 30 s) is the fallback. Cross-app imports open a second socket to the exporting app's store.

## Consequences

- The wire protocol (`hello`, `sub`, `snapshot`, `changes`, `write`, `ack`, `room.*`, `version`) is part of `packages/contract` and versioned.
- `packages/core` holds matching, ordering and diffing shared by the store and the page.
- The change feed is a product requirement, not only an audit log: its retention (7 days or 50,000 rows) bounds cheap resume.
- The `AppStore` test suite must cover hibernation and resume with `@cloudflare/vitest-pool-workers`.
- Scaling past a few hundred sockets per app needs a separate `Room` object or replicas; the protocol allows it.
