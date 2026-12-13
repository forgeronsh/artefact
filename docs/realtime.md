# artefact realtime

> Status: proposal (December 13, 2026), to be validated. It derives from [`brief.md`](brief.md), [`ARCHITECTURE.md`](ARCHITECTURE.md) and [`data-model.md`](data-model.md). The transport choice is argued in [DEC-0004](decisions/DEC-0004-realtime-transport.md).

Every `onSnapshot` in a artefact page is live. A page opens **one WebSocket** to its app's `ArtefactStore` Durable Object and multiplexes every subscription, every write and the room over it. The `ArtefactStore` holds the socket with the Hibernation API, so an open page that does nothing costs no Durable Object duration.

## End to end

```mermaid
sequenceDiagram
  participant P as Page (SDK)
  participant C as IndexedDB cache
  participant W as Worker
  participant S as ArtefactStore (DO)
  P->>C: read cached snapshots of the 27 queries
  C-->>P: deliver with fromCache: true
  P->>W: GET /_artefact/ws (Upgrade, app session cookie)
  W->>W: check session, app
  W->>S: fetch(request) with principal header
  S->>S: acceptWebSocket(ws, [conn, "room:main"]), store attachment
  S-->>P: hello { conn, seq, serverTime }
  P->>S: sub { id: 1, doc: "profile/main", since: 812 }
  P->>S: sub { id: 4, query: { collection: "meals" }, since: 812 }
  S->>S: persist subscriptions, evaluate rules
  S-->>P: changes { sub: 4, seq: 830, ops: [...] } (or snapshot when resume is impossible)
  P->>C: store snapshot + cursor
  P->>P: deliver with fromCache: false
  Note over S: socket idle: the object may hibernate
  P->>S: write { req: 9, ops: [set meals/m_77] }
  S->>S: rules, transaction, version+1, history seq 831
  S-->>P: ack { req: 9, seq: 831, versions }
  S-->>P: changes { sub: 4, seq: 831, ops: [put m_77] } (to every matching socket)
```

### Wire protocol

JSON text frames, one message per frame, schemas in `packages/contract` (`wire.ts`). The `v` field of `hello` versions the protocol.

| Direction | Message | Fields | Meaning |
| --- | --- | --- | --- |
| server | `hello` | `v`, `conn`, `seq`, `principal` (id, level), `limits` | Socket accepted; `seq` is the store's current change sequence |
| client | `sub` | `id`, `doc` or `query`, `since` (optional) | Subscribe; `since` is the last `seq` this client applied for this subscription |
| server | `snapshot` | `sub`, `seq`, `docs` (id, version, data), `complete` | Full state of the subscription; `complete: false` while chunks follow |
| server | `changes` | `sub`, `seq`, `ops` (`put` id, version, data; `remove` id, `reason`) | Incremental change for one subscription |
| client | `unsub` | `id` | |
| client | `write` | `req`, `ops`, `idempotencyKey?` | Ops as in the data model; page writes have no `ifVersion` unless the page passed one |
| server | `ack` | `req`, `seq`, `versions` or `error` (`code`, `message`, `op`) | Result of a write |
| server | `error` | `sub`, `code` | Terminal for one subscription (`invalid_argument`, `resource_exhausted`, `revoked`) |
| client | `room.join` / `room.leave` | `room` | Join a named room (default `main`) |
| client | `room.presence` | `room`, `state` | Set this socket's presence (absolute state) |
| client | `room.emit` | `room`, `topic`, `data` | Ephemeral message |
| server | `room.peers` | `room`, `peers` (conn, user, state, `you`, `kind`) | Full peer list on join and on every change |
| server | `room.msg` | `room`, `topic`, `data`, `from` | Ephemeral message from another socket |
| server | `files` | `change` | The app's files changed; `change` is the new head ([below](#writes-from-mcp-and-the-api)) |
| client/server | `ping` / `pong` | | Keepalive, answered by the runtime without waking the object (auto-response) |

### Subscriptions by query

A subscription is a document path or a query (`collection`, `where`, `orderBy`, `limit`), as in the artifact `db`. The `ArtefactStore`:

1. Validates it with `packages/core` (grammar, filter limits). An invalid one gets `error` at once, as the artifact's error callback does.
2. Stores it in the `subscriptions` table (`conn_id`, `sub_id`, `spec`, `cursor`), so it survives hibernation. Only `conn_id` and the principal (a few hundred bytes) go in the socket's attachment (`serializeAttachment`, limit 16 KiB, checked in the [research note](research/holding-artefacts.md) §4.1): subscriptions stay in a table so they survive hibernation by construction.
3. Answers with a resume (`changes`) or a `snapshot` ([below](#reconnection-and-resume)).
4. Fans out by reading the `subscriptions` table for the collections a write touched and matching sockets by the `conn_id` in their attachment. No in-memory index: spike S1 showed the table alone works and survives hibernation by construction; add an index only if a measurement asks for it.

### Diffs

After a write commits, for each changed document the store looks up the subscriptions on its collection (or its path) and decides, per subscription:

| Before | After | Sent |
| --- | --- | --- |
| not matching or not readable | matching and readable | `put` (added) |
| matching | matching, body changed | `put` (modified) |
| matching | not matching, deleted or no longer readable | `remove` with `reason` (`deleted`, `left`, `hidden`) |

Matching uses the same predicate as SQL (`packages/core`), and rules are applied for the subscription's principal, so a socket never learns of a document it cannot read. For an ordered, limited query (a window), a change can push a document out and pull another in: the store re-runs the window's SQL (cheap at the sizes in the limits) and sends the difference. The page computes `docChanges()` (`added`, `modified`, `removed`, `oldIndex`, `newIndex`) and keeps `docs` in order with the shared comparator. A document that did not change keeps the same frozen snapshot object, as the artifact promises.

One write call produces at most one `changes` message per subscription, with all its ops, so a batch of 50 lands as one render.

### Versions

Every delivered document carries its `version`. The page keeps it for each document; the page shows it on snapshots (see `sdk.md`) and an optional page `ifVersion` uses it. `seq` (store-wide, from the `history` table) is the cursor; `version` (per document) is the concurrency token. They are different numbers on purpose.

### Latency compensation

A page write is applied to the page's local subscriptions at once (`hasPendingWrites: true`), using the shared matcher, then confirmed by the `ack` and the `changes` echo. On an error `ack`, the SDK reverts the local change and calls the write's promise rejection with the code. Writes to one document are sent in order; the SDK queues a second write to a document until the first is acknowledged, which also enforces the artifact rule "one write at a time per document".

## Reconnection and resume

The SDK reconnects with exponential backoff (0.5 s to 30 s, with jitter) on close, on `online` and on `visibilitychange` to visible. On the new socket it resends each subscription with `since` = the last `seq` it applied for it.

```mermaid
flowchart TD
  A["sub { since: s }"] --> B{"since given and<br/>s ≤ current seq?"}
  B -- yes --> C["select history where seq > s<br/>and collection matches"]
  C --> D{"how many?"}
  D -- "≤ 500" --> E["send changes:<br/>current body of each changed doc,<br/>remove for deleted or hidden"]
  D -- "> 500" --> F["send snapshot"]
  B -- "no, or no since" --> F
  E --> G["client: apply, cursor = seq,<br/>deliver fromCache: false"]
  F --> G
```

- The history is kept ([`data-model.md`](data-model.md#history-artefactstore-history)), so resume works after any absence; a tablet left closed for a month with more than 500 matching changes gets a full snapshot instead, which for LifeOS-sized collections (hundreds of documents) is a few hundred kB.
- Resume sends the **current** body of each changed document, not every intermediate state: a document changed ten times while offline arrives once.
- For a window (orderBy plus limit), resume is always a `snapshot`: membership of a window cannot be derived from the feed cheaply.
- A changed rule (a write of `artefact.json`) or a revoked grant ends affected subscriptions with `revoked`, and the store closes sockets whose session is no longer valid (it applies rule changes itself, and is told of session revocation by the Worker through RPC).
- If the socket cannot be opened at all, the SDK falls back to polling `GET /_artefact/snap` every 30 seconds in the foreground (the artifact runtime does the same, "periodic refresh about 30 s"), with the same callbacks.

## Offline cache in the page

On an app's own origin (not in path mode), the SDK keeps an IndexedDB database per app host:

| Store | Key | Value |
| --- | --- | --- |
| `snapshots` | subscription spec (canonical JSON) | docs (id, version, data), `seq` |
| `pending` | write id | ops, created at |
| `meta` | | principal id, store id, protocol version |

- On subscribe, the SDK delivers the cached snapshot first with `fromCache: true`, then the server's answer with `fromCache: false`. The artifact guidance "never seed data on a cached or empty first snapshot" applies unchanged.
- Writes made offline go to `pending` and are applied locally (`hasPendingWrites: true`). On reconnect they are sent in order. Page writes are last-writer-wins, so an offline edit can overwrite a newer edit from another device; the store logs such conflicts (the write's base version is stale) and the hub shows them. Pages that care pass `ifVersion`, and get `conflict` when another write came first.
- The cache is cleared when the principal changes (another sign-in) and when the store id changes (app deleted and re-created).
- The service worker caches the app's files ([`ARCHITECTURE.md`](ARCHITECTURE.md#pwa)); together they make an installed app open and show its last data in airplane mode.

## Presence and ephemeral broadcast (`room`)

The `room` capability copies the artifact's: `emit(topic, data)`, `on(topic, fn)`, `presence(patch)`, `onPeers(fn)`, `join(name)` returning a room with the same calls and `leave()`. Nothing persists; messages may drop; late joiners get presence, not past messages.

- **Where**: in the same `ArtefactStore`, over the same socket. The default room is a socket tag (`room:main`) given at `acceptWebSocket`; fan-out uses `getWebSockets("room:main")`, which works after hibernation. Tags are fixed at accept time, at most 10 per socket of 256 characters (checked, [research note](research/holding-artefacts.md) §4.1), so joining a room later is tracked in the attachment and the `subscriptions` table, and fan-out filters `getWebSockets()`.
- **Presence state** is kept in the socket's attachment when small (under 1 KB), otherwise in an in-memory map restored as empty after a wake (clients resend presence on `hello`). Presence is no authority: it is what the page said.
- **Topics**: as in the artifact, event topics are open to `admin` and up by default; `artefact.json` opens a topic to `interact` (`{ room: { topics: { move: "interact" } } }`). `view` never emits.
- **Agents**: an MCP client can `emit` to a room through the API (`POST /api/v1/apps/:app/room/:room/emit`) with `kind: "agent"`, which is how the assistant could nudge an open page. Not a v1 priority.
- **Rate**: 30 messages per second per socket, messages up to 16 KB; over that, dropped with a `room.error`.

## Fan-out limits and costs

For one owner, the numbers are small; they matter only to show that nothing grows badly.

| Factor | Bound | Note |
| --- | --- | --- |
| Sockets per app | 256 (artefact limit) | One per open page or device; LifeOS has 2 to 4 |
| Subscriptions per socket | 64 | |
| Work per write | changed docs × subscriptions on their collections | A match is an in-memory predicate; windows re-run one indexed SQL query |
| Outbound messages per write | at most one per (socket, subscription) touched | |
| Room message | one send per socket in the room | |

Cost model (Cloudflare pricing, checked in the [research note](research/holding-artefacts.md) §4.1; SQLite storage is billed since January 7, 2026):

- Workers Paid, $5 per month, includes 1 million Durable Object requests and 400,000 GB-s of duration per month.
- With the Hibernation API, an idle socket does not bill duration. Incoming WebSocket messages count as requests at a 20:1 ratio (20 messages are billed as one request). Outgoing messages are not billed. Received WebSocket messages may be up to 32 MiB; large snapshots are still chunked because the outgoing limit is not stated.
- `ping` is answered by `setWebSocketAutoResponse` without waking the object, so keepalives cost nothing.
- LifeOS estimate: 3 devices, 27 subscriptions each, 300 writes a day: about 10,000 incoming messages a month (500 billed requests) and a few minutes of duration. Far inside the included amounts.
- A page left open on a wall display: one socket, hibernated between writes, no cost while idle.

What breaks first if an app is shared widely (not a v1 case): one `ArtefactStore` is single-threaded; fan-out to thousands of sockets per write would take visible time. The answer then is a separate `Room` object per room and read replicas of subscriptions, which the protocol does not prevent.

## Writes from MCP and the API

```mermaid
sequenceDiagram
  participant AI as MCP client
  participant W as Worker (/mcp)
  participant S as ArtefactStore
  participant P1 as Page on phone
  participant P2 as Page on laptop
  AI->>W: data_write [update tasks/t9 ifVersion 4]
  W->>S: RPC write(ops, principal: mcp grant, level owner)
  S->>S: rules, ifVersion check, transaction, seq 912
  S-->>P1: changes { sub: 12, seq: 912, ops: [put t9 v5] }
  S-->>P2: changes { sub: 12, seq: 912, ops: [put t9 v5] }
  S-->>W: { versions: { "tasks/t9": 5 }, seq: 912 }
  W-->>AI: result
```

There is one write path. An MCP write, an API call, an ingestion hook, a job and a page write all end in `ArtefactStore.write`, so every open page updates within one round trip of the commit, and the history records who wrote (`actor`, `on_behalf_of`: the agent and its person, the token, hook or job) with the field-level patch. The hub shows the history per app and per space from the same table.

A file change goes through the same store (`writeFiles`), which records it in the history and sends a `files` message on every socket. The SDK fires `artefact:update` on `window`; the page decides whether to reload. Rules from a changed manifest apply to the next call, and subscriptions the new rules hide end with `revoked`, as in the artifact ("the rules in force are those readers are served"). There is no publish step: the change is live when the write returns ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)).

## Testing

- `packages/core` (matching, diffing, ordering, rules) is tested in plain vitest, without workerd.
- The `ArtefactStore` is tested with `@cloudflare/vitest-pool-workers` (real SQLite and WebSockets in Miniflare): subscribe, write, resume with and without a usable cursor, hibernation (the pool can evict objects; the exact helper is **UNVERIFIED**), rule changes.
- `templates/lifeos` runs in a headless browser against `wrangler dev`: 27 subscriptions, a write from the page, a write through MCP, both pages updated.
