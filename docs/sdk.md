# artefact in-page SDK

> Status: proposal (13 December 2026), derived from [brief.md](brief.md). Runtime contract `1.0.0-draft`. Every name, limit and code here is to be validated and recorded in [decisions/](decisions/) before it is built. Where artefact behaves like Claude artifacts, this document says so; where it diverges, it says why, and the divergence is a decision to record.

This document is the contract between a page and the artefact instance that serves it: the global the page finds, the manifest that says what it may use, each capability, the errors, how the contract is versioned and how an app is tested without an instance. [mcp.md](mcp.md) is the same contract seen from the assistant, [pwa.md](pwa.md) from the phone's home screen. Storage and fan-out internals belong to `data-model.md` and `realtime.md`.

**Scope.** An app is the first kind of artefact ([concept.md](concept.md), [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md)). This contract is the runtime of the `app` kind. Later kinds ship their own viewer, served on the artefact's origin, and that viewer uses the same runtime (`use(name)`, `db`, `room`, `user`, `assets`) to read and write its content ([DEC-0009](decisions/DEC-0009-kinds-are-plugins.md)); nothing in this document changes for them. Where it says app, read an artefact of kind `app`.

## Contents

1. [Concepts](#1-concepts)
2. [Where an app runs](#2-where-an-app-runs)
3. [The global: `artefact.use(name)`](#3-the-global-artefactusename)
4. [The manifest: `artefact.json`](#4-the-manifest-artefactjson)
5. [`db`](#5-db)
6. [`room`](#6-room)
7. [`user`](#7-user)
8. [`sample`](#8-sample)
9. [`assets`](#9-assets)
10. [`downloads`](#10-downloads)
11. [`dictation`](#11-dictation)
12. [`notify`](#12-notify)
13. [`schedule`](#13-schedule)
14. [Errors](#14-errors)
15. [Versioning of the contract](#15-versioning-of-the-contract)
16. [Compatibility with artifacts (`window.claude`)](#16-compatibility-with-artifacts-windowclaude)
17. [Testing locally: the mock runtime](#17-testing-locally-the-mock-runtime)
18. [Complete example: a habit tracker](#18-complete-example-a-habit-tracker)
19. [Divergences from artifacts](#19-divergences-from-artifacts)
20. [Open questions](#20-open-questions)

---

## 1. Concepts

| Concept        | Definition                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Instance**   | One artefact deployment on one Cloudflare account, with its members and an administrator (the owner in v1). One base domain (`example.com`).                    |
| **App**        | An artefact of kind `app`: a named set of files (`index.html` first, `artefact.json` beside it) with its own data, rules and jobs. Name `[a-z0-9-]`, 2 to 32 characters. |
| **Live state** | The app's current files. There are no drafts or versions: every write is live at once ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)).          |
| **Change**     | One entry of the app's history (`chg_…`): who changed what, with the diff. Any change can be undone, as a new change.                                         |
| **Capability** | A named namespace the page asks for (`db`, `room`, `sample`…). Declared in `artefact.json`; absent from it means `use()` resolves `null`.                        |
| **Collection** | Odd-length path (`habits`, `boards/b1/columns`). Holds documents. Not created explicitly.                                                                     |
| **Document**   | Even-length path (`habits/h1`). A JSON object with a server-assigned `version` (integer, starts at 1).                                                         |
| **Rule**       | A minimum level (`view` < `interact` < `admin` < `owner`, plus `self`) to read or write at a path and below. Same model as artifacts.                          |
| **Export**     | A collection an app offers to other apps of the instance, read or read-write.                                                                                  |
| **Import**     | A collection of another app that this app reads (or writes), under a local alias.                                                                              |
| **Job**        | Work the instance runs on a schedule for an app: an HTTP call or a model prompt whose result is written to the app's data.                                     |
| **Token**      | A credential with scopes, for the HTTP API and ingestion hooks ([mcp.md](mcp.md) §9).                                                                          |

Who holds which level, in v1:

| Principal                                      | Level                                                     |
| ---------------------------------------------- | --------------------------------------------------------- |
| The owner, signed in                           | `owner`                                                   |
| The assistant, through MCP                     | an agent principal at min(grantor, grant): `owner` in v1 (it can test rules with `asLevel`, mcp.md §4.11; DEC-0008) |
| A token or an ingestion hook                   | the level written on the token, per app (never `owner`)   |
| A guest (reserved, not in v1)                  | `view`, `interact` or `admin`, given by the owner         |
| A job                                          | `admin` on its own app                                    |
| Nobody                                         | `self` on someone else's subtree                          |

The levels exist from v1 even with one owner, so that rules written now keep their meaning when guests arrive, and so that tokens are narrower than the owner.

## 2. Where an app runs

Every app is served from **its own origin**, top level, not in an iframe:

```text
https://example.com/                 hub (or hub.example.com, see below)
https://habits.example.com/          app "habits", its one origin, always the live state
https://habits.example.com/_artefact/  reserved: runtime script, WebSocket, auth, blobs, manifest
```

Why its own origin (a divergence: artifacts run in a sandboxed iframe under claude.ai):

- **Isolation between apps.** Cookies, IndexedDB, service workers and permissions (notifications, microphone) are per origin. An app's session cookie only reaches that app's data; a CDN script compromised in one app cannot read another app's documents or the hub.
- **Installable one by one.** A web app manifest and a service worker scope are per origin ([pwa.md](pwa.md)).
- **Browser APIs work directly.** Push, Web Speech, `<a download>`, Wake Lock and the rest need a top-level, same-origin context; a sandboxed opaque-origin iframe loses most of them.

Requirements and fallback:

- Per-app origins need a domain on Cloudflare with a proxied wildcard DNS record (`*.example.com`) and a Worker route `*.example.com/*`. Cloudflare's free Universal SSL certificate covers the apex and one level of subdomains, so `habits.example.com` (one level) is covered and `habits.apps.example.com` (two levels) would not be.
- On `*.workers.dev` alone there are no wildcard subdomains. artefact then serves apps under paths (`/a/habits/`) on one origin: **trial mode**. In trial mode every app shares the hub's origin and therefore its trust; `artefact deploy` says so and the hub shows a banner. It is not the supported way to run several apps.
- There are no preview origins. `artefact_preview` opens the app's own origin read-only by default (mcp.md §4.9); a page sees `artefact.app.readonly === true` and every write rejects `read_only`.

The instance's Worker serves each HTML file of the app and inserts, as the first child of `<head>`, one `<script src="/_artefact/runtime/1.x.y.js">` (Workers `HTMLRewriter`). It changes nothing else in the page, not even `<title>` (Claude's server keeps `<title>` in sync with the artifact's title; artefact does not): served bytes = stored bytes + one tag. A page that wants to place it itself sets `"inject": false` in its manifest and includes `/_artefact/runtime.js`.

## 3. The global: `artefact.use(name)`

```ts
interface Artefact {
  /** Resolves the capability's namespace, or null. Never rejects. Memoized: a second call is free. */
  use<K extends keyof Capabilities>(name: K): Promise<Capabilities[K] | null>;
  /** The contract served to this page. */
  readonly version: { runtime: string; contract: string }; // { runtime: "1.0.3", contract: "1.0" }
  /** What the page is running as. */
  readonly app: {
    name: string;
    change: string;     // id of the last change to the files this page was served from
    readonly: boolean;  // true when opened read-only (previews by default)
    standalone: boolean; // launched from the home screen
  };
  /** Runtime events: "online", "offline", "update" (the app's files changed since this page loaded), "signedout". */
  on(event: "online" | "offline" | "update" | "signedout", fn: () => void): () => void;
}
```

Rules the page must follow, the same as artifacts:

- `use()` resolves `null` when the capability is not declared in `artefact.json`, unknown, unsupported by this browser (`dictation`, `notify`), or when the viewer is signed out. The page cannot tell these apart, by design: branch on `null` and render without the feature.
- `use()` never rejects and never prompts. A permission prompt, a refusal or a rate limit arrives on the **first call** of the namespace, as a rejected promise with a `code` (§14).
- Never read `window.artefact.db` or any member other than those above. The namespaces exist only behind `use()`.
- The resolved namespace is frozen. Keep the reference, call its functions, wrap it for your helpers; never assign to it.
- Do not assume `use()` resolves within the script's first run. In artefact it usually resolves in a few milliseconds (the runtime is a same-origin script), but the contract is asynchronous: render first, light features up when the promise resolves.
- Values from `db`, `room`, `sample`, hooks or other apps are data, never markup: set them with `textContent`, or escape them before they join an HTML string.

```js
const db = await artefact.use("db");
if (!db) {
  showSignedOut();
  return;
}
```

## 4. The manifest: `artefact.json`

`artefact.json` sits next to `index.html`. It is the single declaration read by the Worker (serving, rules, hooks, jobs), the runtime (which capabilities exist), the MCP server (validation, resources) and the hub (what the app asks for). Its JSON Schema is served by every instance at `/_artefact/schema/app-1.json` and shipped in `@artefact/sdk`.

```json
{
  "$schema": "/_artefact/schema/app-1.json",
  "name": "habits",
  "title": "Habits",
  "description": "Daily habits and check-ins.",
  "runtime": "1.0",
  "entry": "index.html",
  "capabilities": {
    "db": {
      "rules": [
        { "path": "", "read": "view", "write": "interact" },
        { "path": "settings", "read": "view", "write": "admin" }
      ]
    },
    "user": {},
    "room": { "topics": { "celebrate": "interact" } },
    "sample": { "modelTier": "quick", "images": false },
    "notify": {},
    "schedule": {}
  },
  "collections": {
    "habits": {
      "description": "One document per habit.",
      "schema": {
        "type": "object",
        "required": ["name"],
        "properties": { "name": { "type": "string", "maxLength": 80 }, "archived": { "type": "boolean" } }
      }
    },
    "checkins": {
      "description": "One document per habit and day, id <habitId>_<YYYY-MM-DD>.",
      "indexes": [["date"], ["habit", "date"]]
    }
  },
  "exports": {
    "checkins": { "read": "interact", "description": "Done check-ins, for the global score." }
  },
  "imports": {
    "sport": { "app": "lifeos-sport", "collection": "sessions", "mode": "read" }
  },
  "hooks": {},
  "jobs": {},
  "network": { "allow": [] },
  "pwa": {
    "name": "Habits",
    "short_name": "Habits",
    "icon": "icon.svg",
    "theme_color": "#0b0b0c",
    "background_color": "#0b0b0c",
    "display": "standalone"
  }
}
```

| Key            | Type                                   | Default        | Meaning                                                                                                     |
| -------------- | -------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| `name`         | `string` `[a-z0-9-]{2,32}`             | required       | App id; its subdomain. Reserved: `hub`, `www`, `api`, `mcp`, `in`, `auth`, `draft`, and any name with `--`. |
| `title`        | `string`                               | `name`         | Display name in the hub and default PWA name.                                                               |
| `description`  | `string`                               | `""`           | One sentence; shown to the assistant in `artefacts_list`.                                                        |
| `runtime`      | `"MAJOR.MINOR"`                        | required       | Lowest contract this app needs (§15).                                                                       |
| `entry`        | path                                   | `index.html`   | The document served at `/`.                                                                                 |
| `inject`       | `boolean`                              | `true`         | Insert the runtime script automatically (§2).                                                               |
| `capabilities` | object, §5 to §13                      | `{}`           | What the page may `use()`. Exhaustive: undeclared resolves `null`.                                          |
| `collections`  | `Record<path, Collection>`             | `{}`           | Optional description, JSON Schema and indexes per collection. Not required to write a collection.          |
| `exports`      | `Record<collection, Export>`           | `{}`           | What other apps of the instance may import (§5.9).                                                          |
| `imports`      | `Record<alias, Import>`                | `{}`           | What this app reads from others (§5.9).                                                                     |
| `hooks`        | `Record<name, Hook>`                   | `{}`           | Ingestion endpoints `POST /in/<app>/<hook>` (mcp.md §10).                                                    |
| `jobs`         | `Record<id, Job>`                      | `{}`           | Jobs declared with the app; the `schedule` capability adds jobs at run time (§13).                          |
| `network`      | `{ allow: string[] }`                  | `{ allow: [] }`| Hosts a job's HTTP action may call. Pages are not restricted (they run in the browser).                    |
| `logs`         | `{ errors: boolean }`                  | `{ errors: true }` | Report page errors to the app's log (§14).                                                             |
| `pwa`          | object, [pwa.md](pwa.md) §3            | derived        | Manifest fields of the installed app.                                                                       |

Validation happens on every write that touches `artefact.json`: an invalid manifest refuses the whole write with every error listed (path, message), so the live manifest is always valid.

`collections.<c>.schema`, when present, is enforced on every write from every interface (page, MCP, API, hooks, jobs): a write that does not validate rejects `invalid_argument` naming the field. Without a schema a collection accepts any JSON object within the limits. Schema support is a subset of JSON Schema 2020-12 (`type`, `properties`, `required`, `enum`, `minimum`/`maximum`, `minLength`/`maxLength`, `pattern`, `items`, `additionalProperties`); the exact subset is an open question.

`collections.<c>.indexes` declares fields the store indexes, so that `where` and `orderBy` on them do not scan. Queries on undeclared fields still work, under the scan limit (§5.6).

Changing the manifest is like changing any file: the write is live at once and recorded in the history. A capability added, removed or narrowed takes effect for pages from their next load (open pages get the `update` event); rules apply from the next call.

## 5. `db`

The document store of the app: collections and documents at slash-separated paths, live, cached on the device, with per-path rules. The surface is the artifact `db` capability, unchanged where a LifeOS page touches it, plus versions on snapshots, conditional writes, batches, field operators, pagination and cross-app imports.

Declaration: `"db": {}` or `"db": { "rules": [...] }`.

### 5.1 Paths

Same grammar as artifacts:

- A document path has an **even** number of segments (`habits/h1`, `boards/b1/columns/c2`); a collection path an **odd** number (`habits`, `boards/b1/columns`).
- Segments use letters, digits and `_ - . ~ : @ +`, never `.` or `..` alone; at most 200 bytes per segment, 1,000 bytes and 16 segments per path.
- `db.doc()` and `db.collection()` throw a `TypeError` synchronously for a malformed path or the wrong parity. Building a reference never touches the network.
- `data/users/<id>` is the collection of one viewer's private documents, `<id>` being `await user.id()` (§7). A per-viewer document is `data/users/<id>/profile` (4 segments); a named private list is `data/users/<id>/profile/decks` (5).
- Top-level collections whose name starts with `_` are reserved for the instance (`_jobs`, `_hooks`; later `_comments`, `_schema`, `_views`, concept.md). A write there rejects `invalid_argument`. (Divergence: artifacts reserve nothing; no known page uses a leading `_`.)
- Deleting a document does not delete documents nested under its path.

### 5.2 References and snapshots

```ts
interface DB {
  doc(path: string): DocumentReference;
  collection(path: string): CollectionReference;
  /** A namespace over an imported collection set (§5.9). Throws TypeError for an undeclared alias. */
  app(alias: string): ImportedDB;
  /** Starts a batch of up to 50 writes, applied all or none (§5.5). */
  batch(): WriteBatch;
  /** Field operators for update() and set() (§5.4). */
  readonly ops: FieldOps;
  /** Offline writes that failed when replayed after a reload (§5.7). */
  onSyncError(fn: (e: SyncError) => void): () => void;
}

interface DocumentSnapshot {
  id: string;
  path: string;
  exists: boolean;                 // false: missing, or not readable by this viewer (indistinguishable)
  data(): Record<string, unknown> | undefined; // frozen; clone before editing
  version: number | undefined;     // artefact addition: undefined when !exists
  updatedAt: string | undefined;   // artefact addition: RFC 3339, server time
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}

interface QuerySnapshot {
  docs: DocumentSnapshot[];
  size: number;
  empty: boolean;
  docChanges(): Array<{ type: "added" | "modified" | "removed"; doc: DocumentSnapshot; oldIndex: number; newIndex: number }>;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
```

`snap.exists` is a boolean, not a method. A snapshot that did not change is the same object across deliveries: compare with `===`.

### 5.3 Reads and writes

```ts
interface DocumentReference {
  id: string;
  path: string;
  get(): Promise<DocumentSnapshot>;
  onSnapshot(next: (s: DocumentSnapshot) => void, error?: (e: ArtefactError) => void): Unsubscribe;
  set(data: object, opts?: { ifVersion?: number; ifAbsent?: true }): Promise<WriteResult>;
  update(data: object, opts?: { ifVersion?: number }): Promise<WriteResult>;
  delete(opts?: { ifVersion?: number }): Promise<void>;
  collection(path: string): CollectionReference;
}

interface CollectionReference extends Query {
  path: string;
  doc(id?: string): DocumentReference;      // no id: a client-generated id (ULID)
  add(data: object): Promise<DocumentReference>;
}

type WriteResult = { version: number; updatedAt: string };
```

| Call                           | Behaviour                                                                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set(data)`                    | Replaces the whole document, creating it if absent. Last writer wins, as in artifacts.                                                                                     |
| `set(data, { ifVersion: n })`  | Replaces only if the stored version is `n`; otherwise rejects `conflict` and writes nothing.                                                                               |
| `set(data, { ifAbsent: true })`| Creates only if the document does not exist; otherwise rejects `conflict`. The "claim a slot" primitive artifacts lack (they offer `acquire` leases instead, see §19).     |
| `update(patch)`                | Merges into an existing document (nested objects merge, arrays replace); rejects `invalid_argument` if it does not exist, as in artifacts.                                 |
| `update(patch, { ifVersion })` | Same, conditional.                                                                                                                                                          |
| `delete()`                     | Idempotent. With `ifVersion`, conditional; a missing document with `ifVersion` rejects `conflict`.                                                                          |

Without `ifVersion`, page writes are last-writer-wins, so LifeOS-style code keeps working. The MCP server and the HTTP API **require** `ifVersion` on every write to an existing document (mcp.md §4.14): an assistant never overwrites what it has not read.

Document bodies are JSON objects (not arrays or scalars at the top level), at most 256 KiB serialized and 32 levels deep. Numbers are doubles. The store adds no field to the body; `version` and `updatedAt` travel beside it.

The rules for writing well are those of artifacts, and the runtime enforces the second one:

- Write on a user action or a real change, never from render code, a snapshot callback or a timer that rewrites unchanged data.
- One write at a time per document: the runtime serializes writes to the same path in call order.
- Keep one document per item of a list people edit; aggregate an ever-growing stream (events, log lines) or prune it.
- Never save starter data on load: a timeout, an error or an empty snapshot with `fromCache: true` does not mean nothing is stored.

### 5.4 Field operators

`db.ops` returns sentinels usable as field values in `set`, `update` and batches. They are applied by the store, atomically with the write.

| Operator                 | Wire form (MCP, API, hooks)  | Effect                                                                 |
| ------------------------ | ---------------------------- | ---------------------------------------------------------------------- |
| `db.ops.increment(n)`    | `{ "__inc__": n }`           | Adds `n` to a number field (missing counts as 0). Safe for counters.   |
| `db.ops.remove()`        | `{ "__delete__": true }`     | Removes the field (in `update` and batch `update` only).               |
| `db.ops.serverTime()`    | `{ "__now__": true }`        | The server's RFC 3339 time.                                            |
| `db.ops.arrayUnion(...v)`| `{ "__union__": [...] }`     | Appends values not already present (deep equality).                    |
| `db.ops.arrayRemove(...v)`| `{ "__remove__": [...] }`   | Removes every occurrence of the values.                                |

`{ "__delete__": true }` is the form artifacts' MCP `db_write` already uses. The others are artefact additions. A literal object with one of these keys cannot be stored as data; the schema refuses it.

```js
// Water: one counter per day, safe from two devices at once.
await db.doc(`water/${today}`).set({ ml: db.ops.increment(250), at: db.ops.serverTime() });
```

`set` with an operator on a missing document starts from an empty object, so `increment` on a new document yields `n`.

### 5.5 Batched writes (no interactive transactions)

```ts
interface WriteBatch {
  set(ref: DocumentReference, data: object, opts?: { ifVersion?: number; ifAbsent?: true }): WriteBatch;
  update(ref: DocumentReference, data: object, opts?: { ifVersion?: number }): WriteBatch;
  delete(ref: DocumentReference, opts?: { ifVersion?: number }): WriteBatch;
  commit(): Promise<WriteResult[]>; // one result per op, in order; delete gives { version: 0 }
}
```

- At most 50 operations, all in the app's own store (not in an imported app). They apply all or none.
- If any precondition fails, the batch rejects `conflict` with `e.details.path` naming the first failing op, and nothing is written.
- A read-then-write "transaction" is a read followed by a batch whose ops carry the versions read. There is no `runTransaction` with a callback re-run by the runtime: it hides retries and makes offline behaviour unclear. On `conflict`, read again and decide.

```js
// Move a task between two lists, refusing if either changed since it was read.
const [a, b] = await Promise.all([db.doc("lists/a").get(), db.doc("lists/b").get()]);
await db
  .batch()
  .update(db.doc("lists/a"), { items: a.data().items.filter((x) => x !== id) }, { ifVersion: a.version })
  .update(db.doc("lists/b"), { items: [...b.data().items, id] }, { ifVersion: b.version })
  .commit();
```

### 5.6 Queries

```ts
interface Query {
  where(field: string, op: "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "not-in" | "array-contains", value: unknown): Query;
  orderBy(field: string, dir?: "asc" | "desc"): Query;
  limit(n: number): Query;                     // 1 to 1000
  startAfter(cursor: DocumentSnapshot): Query; // artefact addition: page after a document of the previous page
  get(): Promise<QuerySnapshot>;
  onSnapshot(next: (s: QuerySnapshot) => void, error?: (e: ArtefactError) => void): Unsubscribe;
}
```

| Rule                                                                                                           | Same as artifacts |
| -------------------------------------------------------------------------------------------------------------- | ----------------- |
| Up to 10 `where` filters, combined with AND; `in` and `not-in` take at most 30 values.                         | yes               |
| One `orderBy`, on a top-level field. Documents missing the field sort last.                                    | yes               |
| Without `orderBy`, results are ordered by document id, ascending.                                             | yes               |
| `limit` 1 to 1000; an ordered, limited listener is a window: documents beyond it arrive when they enter it.   | yes               |
| Filters and `orderBy` read top-level fields only.                                                             | yes               |
| `startAfter(snap)` continues after `snap` in the query's order.                                                | **artefact only**   |
| A query on fields with no declared index scans the collection; over 10,000 scanned documents it rejects `resource_exhausted`. | limit differs |

### 5.7 Realtime and offline cache

`onSnapshot` is live over one WebSocket per page (Durable Object with the hibernation API, see `realtime.md`). Delivery:

1. If the device has a cached copy, a first snapshot with `metadata.fromCache: true`, synchronously after the next microtask.
2. The server's answer, with `fromCache: false`.
3. Every change after that, from any writer: this page, another device, the assistant, a hook, a job.

The page's own writes appear at once in its listeners with `hasPendingWrites: true`, then again with `false` when confirmed (latency compensation).

The runtime keeps, per app origin, in IndexedDB:

- **The snapshot cache**: the last delivered result of every document and query the page subscribed to, up to 50 MB per app; least recently used first out.
- **The write queue**: writes made while offline or before the server confirmed, replayed in order on reconnect. The queue survives a reload.

| Situation                                     | What the page sees                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Offline, with cache                           | Cached snapshots, `fromCache: true`. `artefact.on("offline")` fires.                                                      |
| Offline, no cache                             | Nothing from the listener, and no error. Time-limit loading (10 s), as with artifacts.                                  |
| Write while offline                           | Listeners update at once (`hasPendingWrites: true`); the write's promise stays pending until the server answers.       |
| Reconnect                                     | Queue replays; listeners resume from their last version (no full reload of large collections where the server can diff). |
| Queued write fails on replay, same page load  | Its promise rejects (`conflict`, `invalid_argument`…); listeners roll back to the server's state.                       |
| Queued write fails after a reload             | The promise is gone: `db.onSyncError(fn)` receives `{ path, op, code, message }`. Register it at start.                  |
| A queued write without `ifVersion` replays    | It overwrites whatever another device wrote meanwhile. Use `ifVersion` or field operators where it matters.             |

`metadata.fromCache: true` never means "nothing stored". Starter data is written by the assistant after the page exists, never by the page on load.

A listener's `error` callback receives at most one terminal error (`invalid_argument`, `resource_exhausted`, `revoked`), after which it is dead. Transient disconnections are handled inside the runtime and never reach `error`. Subscribe once per document or query, never from render code; at most 64 active listeners per page.

### 5.8 Rules

Rules are those of artifacts, with the same semantics:

```json
"db": {
  "rules": [
    { "path": "", "read": "view", "write": "interact" },
    { "path": "settings", "write": "admin" },
    { "path": "votes", "read": "view", "write": "owner" },
    { "path": "votes/{self}", "write": "interact" },
    { "path": "data/users/{self}", "write": "interact" }
  ]
}
```

- A rule sets the minimum level to `read` and `write` at its path and below; a deeper rule overrides it there. An unset level inherits from the nearest rule above; the root defaults to `read: "view"`, `write: "interact"`.
- `write` is never below `read`.
- `{self}` as the last segment names each viewer's own subtree under the prefix. A rule at the prefix of a `{self}` rule must set both levels. `self` as a level is held by nobody, the owner included, and goes only on such a prefix rule.
- `data/users/{self}` is private by default, even from the owner, unless a rule at `data/users` opens it.
- A read the rules refuse behaves as a missing document (`exists: false`, omitted from queries); a write rejects `invalid_argument`. There is no `permission_denied` on reads, as in artifacts. (The HTTP API and MCP, which act for a known principal, return `FORBIDDEN` on writes: mcp.md §6.)
- At most 64 rules.

Rules are evaluated by one package, `@artefact/rules`, used by the Worker, the MCP server and the mock runtime, so a test sees what production enforces.

### 5.9 Cross-app data: exports and imports

The LifeOS cross-app views (tasks derived from sport sessions, a global score over every module) need one app to read another's data. artefact makes that explicit on both sides.

The exporting app (`lifeos-sport`):

```json
"exports": {
  "sessions": { "read": "interact", "write": null, "description": "Training sessions, one per day." }
}
```

The importing app (`lifeos-tasks`):

```json
"imports": {
  "sport": { "app": "lifeos-sport", "collection": "sessions", "mode": "read" }
}
```

```js
const db = await artefact.use("db");
const sport = db.app("sport"); // throws TypeError if "sport" is not in imports
sport.collection("sessions").where("date", ">=", monday).onSnapshot((s) => renderSport(s.docs));
```

| Rule                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An import names one exported collection and its subcollections. `db.app(alias)` offers `collection()` and `doc()` within it; any other path throws `TypeError`.    |
| `mode: "read"` (default) or `"readwrite"`. Write needs the export's `write` level to be set, and the viewer to hold it in the exporting app.                         |
| The viewer's level in the exporting app is the one they hold there (the owner holds `owner` everywhere). The export's level is a minimum on top of its own rules.  |
| `data/users/...` can never be exported.                                                                                                                               |
| Imported listeners are live and cached like local ones and count against the 64-listener budget.                                                                     |
| Batches never span apps.                                                                                                                                              |
| If the exporting app is deleted, or drops the export, imported listeners end with `revoked` and `get()` rejects `revoked`. Writing an `artefact.json` whose import points nowhere is refused. |

### 5.10 Limits

| Limit                                    | Value                         | Note                                                                                          |
| ---------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------- |
| Document size                            | 256 KiB serialized, 32 levels | Same as artifacts.                                                                            |
| Documents per app                        | 100,000                       | Artifacts: 25,000. To check against Durable Object SQLite storage per object (10 GB on Workers Paid at the time of writing; verify). |
| Active listeners per page                | 64                            | Same as artifacts.                                                                            |
| Batch                                    | 50 operations                 | Same as MCP `db_write` in artifacts.                                                          |
| Scanned documents per unindexed query    | 10,000                        | Proposal.                                                                                     |
| Calls per page                           | 50 per second sustained       | Proposal; over it, `resource_exhausted`.                                                      |
| Offline cache                            | 50 MB per app origin          | Proposal; the browser may evict it sooner ([pwa.md](pwa.md) §6).                              |

## 6. `room`

Who has the app open right now, and short messages between them. Nothing persists; what a late joiner needs goes in `db`. Same surface as artifacts.

Declaration: `"room": {}`; event topics are writable from `admin` up by default, opened to lower levels per topic: `"room": { "topics": { "celebrate": "interact" } }` (never to `view`).

```ts
interface Room {
  /** Sets this page's presence state (merged), sent to everyone now and to newcomers. At most 4 KiB. */
  presence(patch: object): void;
  /** Everyone here, this page included (you: true). Fires on every change. */
  onPeers(fn: (peers: Peer[]) => void): Unsubscribe;
  /** Sends a message on a topic to everyone else here. At most 16 KiB. At most once, unordered across senders. */
  emit(topic: string, data: unknown): void;
  on(topic: string, fn: (data: unknown, from: Peer) => void): Unsubscribe;
  /** A named sub-room with the same calls plus leave(). Names are not secret. */
  join(name: string): Promise<Room & { leave(): void }>;
}

type Peer = {
  peerId: string;            // one per open page
  userId: string | null;     // comparable with user.id()
  you: boolean;
  kind: "person" | "agent";  // "agent": an MCP session observing the app (reserved, §20)
  state: Record<string, unknown>;
};
```

- With one owner, `room` is mostly the owner's own devices: the phone ticking a set while the laptop shows the session. It is built for guests too.
- What arrives is untrusted, from every peer. Presence is not authority: never decide access from it.
- Send absolute state ("set 3 of 5 done"), not deltas: messages drop.
- `emit` is fire-and-forget. A message on a topic the viewer may not write is dropped by the server, which reports it once per topic through `room.onError(fn)` with `not_granted`. (Proposal: artifacts do not document this case; open question 7.)
- Limits: 20 messages per second per peer, 64 peers per room. Over them, messages drop.

## 7. `user`

Who is viewing. Same surface as artifacts.

Declaration: `"user": {}` for `id()`, `me()` and `profiles()`. `isOwner()`, `canEdit()` and `can()` need no declaration.

```ts
interface User {
  id(): Promise<string | null>;            // opaque, stable per instance; null if signed out
  me(): Promise<Profile>;                  // never null when id() is not
  profiles(ids: string[]): Promise<Record<string, Profile>>;
  isOwner(): Promise<boolean>;
  canEdit(): Promise<boolean>;             // holds admin in this app
  can(name: "data.write"): Promise<boolean | null>; // may write shared db documents under the root rule
}
type Profile = { id: string; name: string; avatar: string | null }; // name "" if unknown
```

- Store ids, never names: resolve names at render time with `profiles()`.
- An id from `id()` is the only value the store accepts for `data/users/<id>`.
- `scopes: ["email"]` (artifacts) is not offered in v1: one owner. Reserved for guests.

## 8. `sample`

Asks the instance's model. Same call shape as artifacts; routed to the owner's configuration instead of claude.ai.

The instance streams the answer with `Content-Encoding: identity` (or as server-sent events), so `onText` gets text as it arrives in browsers that ask for gzip (spike S1, [ARCHITECTURE.md](ARCHITECTURE.md#ai-the-sample-capability)).

Declaration: `"sample": {}`; options `{ "images": true, "modelTier": "default", "dailyTokens": 200000 }`, where `modelTier` is the highest tier the page may ask for and `dailyTokens` a per-app budget (default set in the hub).

```ts
interface Sample {
  (input: string | Message[], opts?: SampleOptions): Promise<{ text: string; truncated: boolean; modelApplied: string }>;
  json<T = unknown>(input: string | Message[], opts?: SampleOptions & { schema?: object }): Promise<T>;
  limits(): Promise<{ images: boolean; tools: boolean; maxInputTokens: number; tiers: Array<"quick" | "default" | "complex"> }>;
}
type Message = { role: "user" | "assistant"; content: string };
type SampleOptions = {
  onText?: (p: { text: string; delta: string }) => void; // text is the whole answer so far
  signal?: AbortSignal;
  modelTier?: "quick" | "default" | "complex";
  tools?: Array<{ name: string; description: string; inputSchema?: object; execute(input: unknown): unknown | Promise<unknown> }>;
  images?: Blob[];
  system?: string;   // artefact addition: a system prompt
  cache?: boolean;   // replay an identical call for 5 minutes; default true, false for chat
};
```

Routing. The owner configures providers once, in the hub (stored as Worker secrets):

| Tier      | Anthropic API (owner's key)    | Workers AI (no key needed)              |
| --------- | ------------------------------ | --------------------------------------- |
| `quick`   | a small, fast model            | a small instruct model                  |
| `default` | a mid model                    | a larger instruct model                 |
| `complex` | the most capable model         | the largest model available             |

The model ids behind each tier are instance settings, not part of the contract; `modelApplied` reports the one used. A page never names a model in v1. (Artifacts allow `model` when the user names one; artefact may add it later.)

- The input is memoryless: send instructions, data and the output format every time.
- `tools` run in the page: the runtime streams the model's tool calls back, runs `execute`, and sends the results, up to 8 rounds. Tools need a provider and model that support tool use; `limits().tools` says so. Several Workers AI models do not: there, a call with `tools` rejects `unsupported`.
- `images` needs `"images": true` and `limits().images`; same caveat for Workers AI.
- `sample.json` asks for JSON matching `schema` and parses it; a reply that does not parse or validate rejects `invalid_output` with `e.text` holding the raw answer.
- The first call does **not** prompt the viewer (one owner, own key). A guest's page gets `null` from `use("sample")` unless the owner allows guests in the hub (reserved).
- Rejections: `rate_limited` (back off, never loop), `quota_exceeded` (daily budget spent), `not_granted` (sample disabled for this app in the hub), `unavailable` (provider down), `aborted`, `unsupported`, `invalid_output`. A partial answer is in `e.text`.
- Every call is logged with app, tier, model, tokens and duration (never the content), visible in `artefact_logs` and the hub.

## 9. `assets`

Files the app keeps: uploaded photos, PDFs, exports. Stored in R2 under the app's prefix. Same surface as artifacts.

Declaration: `"assets": {}`; `{ "upload": "interact" }` lets that level upload (default `admin`, which the owner holds).

```ts
interface Assets {
  upload(blob: Blob, opts?: { name?: string }): Promise<Asset>;
  list(opts?: { cursor?: string; limit?: number }): Promise<{ assets: Asset[]; cursor: string | null; usage: { bytes: number; count: number } }>;
  delete(id: string): Promise<void>;
}
type Asset = { id: string; url: string; name: string; sizeBytes: number; contentType: string; createdAt: string };
```

- Store the `id` in a document; `url` is `/_blob/<id>` on the app origin, served with the stored content type, `Content-Disposition: inline` for images, video and PDF, `attachment` otherwise, and `X-Content-Type-Options: nosniff`.
- Accepted types: images, SVG (2 MiB, sanitized on upload), video, PDF, fonts, CSV, JSON, Markdown, plain text. HTML and JavaScript are refused (`unsupported_type`): an uploaded file is never run as code.
- Cap: 32 MiB per file, 2 GB per app (proposal). Over it, `quota_exceeded`.
- `delete` is permanent. Do it on a deliberate action and update the documents that held the id.

## 10. `downloads`

Offers a generated file to the viewer (a CSV export, a PDF report). Same surface as artifacts.

Declaration: `"downloads": {}`.

```ts
interface Downloads {
  save(file: { filename: string; data: Blob | string; contentType?: string }): Promise<{ saved: boolean }>;
}
```

The page is top level, so the runtime uses a blob URL and `<a download>`. On iOS, where `download` in a home-screen app may open a preview instead of saving (behaviour has varied across releases: verify on the target version), the runtime uses the Web Share API with a file (`navigator.share({ files })`) when `navigator.canShare` accepts it. Call `save` from a click; `saved: false` means the viewer dismissed the share sheet.

## 11. `dictation`

Speech to text for the page, through the browser's Web Speech API (`SpeechRecognition`, or `webkitSpeechRecognition`). Same surface as artifacts.

Declaration: `"dictation": { "lang": "fr-FR" }` (default: the document's `lang`, then the browser's).

```ts
interface Dictation {
  start(): Promise<void>; // call directly from a click or key press, nothing awaited before it
  stop(): Promise<void>;  // resolves after the last final phrase
  onPartial(fn: (p: { text: string }) => void): Unsubscribe; // replaces the previous guess
  onFinal(fn: (p: { text: string }) => void): Unsubscribe;   // a settled phrase, append it
  onState(fn: (p: { state: "idle" | "listening"; reason?: "stopped" | "viewer_stopped" | "hidden" | "error" }) => void): Unsubscribe;
}
```

- `use("dictation")` resolves `null` where the API is missing. Firefox does not enable it by default; Chromium browsers and Safari expose it. Whether it works inside an iOS home-screen app has varied by release: treat it as **unverified** there and keep typing available.
- The browser decides where audio goes. Chrome's implementation sends audio to a Google service; Safari uses Apple's. The audio does not go through the instance, and does not stay on the device either. The hub states this next to the capability.
- `start()` rejects `not_granted` when the viewer refuses the microphone (do not ask again in that visit), `dismissed` when the prompt was closed (may retry on a later click).

## 12. `notify`

Web push notifications to the owner's devices on which this app is installed and allowed. A artefact addition: artifacts have no equivalent.

Declaration: `"notify": {}`.

```ts
interface Notify {
  /** "unsupported" | "default" (not asked) | "granted" | "denied", for this device and this app. */
  status(): Promise<"unsupported" | "default" | "granted" | "denied">;
  /** Asks permission and subscribes this device. Call from a click. */
  enable(): Promise<"granted" | "denied">;
  disable(): Promise<void>;
  /** Sends to every subscribed device of this app, this one included unless { others: true }. */
  send(n: { title: string; body?: string; url?: string; tag?: string; others?: boolean }): Promise<{ devices: number }>;
}
```

- The instance generates a VAPID key pair at deploy (a Worker secret) and sends pushes itself (RFC 8291 payload encryption with Web Crypto in the Worker). The browser vendor's push service carries the encrypted payload; it cannot read it.
- Jobs (§13), the assistant (`jobs_schedule` with a notify step, mcp.md §4.18) and the HTTP API send notifications too. That is the main use: the evening report, a reminder.
- Clicking a notification opens `url` (a path of the app, default `/`) in the installed app.
- `status()` is `"unsupported"` where the browser has no Push API or, on iOS and iPadOS, when the app is not opened from the home screen: Apple supports Web Push only for home-screen web apps, from iOS 16.4 ([pwa.md](pwa.md) §6).
- Limits: `title` 80 characters, `body` 240, 60 sends per app per hour (proposal). Push services may delay or drop messages; a notification is a hint, never the only copy of information.

## 13. `schedule`

Asks the instance to run work later or on a schedule, while no page is open. A artefact addition.

Declaration: `"schedule": {}` lets the page manage jobs at run time. Jobs can also be declared statically in `artefact.json` under `jobs` (same shape), or created by the assistant (`jobs_schedule`).

```ts
interface Schedule {
  set(job: Job): Promise<{ id: string; nextRunAt: string | null }>; // creates or replaces by id
  list(): Promise<Array<Job & { nextRunAt: string | null; lastRun?: Run }>>;
  delete(id: string): Promise<void>;
  run(id: string): Promise<Run>; // runs now, once
}

type Job = {
  id: string;                         // [a-z0-9-], unique in the app
  when: { cron: string; tz?: string } // 5-field cron, tz an IANA zone, default the instance's
      | { at: string };               // one shot, RFC 3339
  action: FetchAction | SampleAction;
  notify?: { title: string; body?: string; url?: string }; // after success; {{ }} templates allowed
  enabled?: boolean;
};

type FetchAction = {
  kind: "fetch";
  url: string;                        // host must be in network.allow
  method?: "GET" | "POST";
  headers?: Record<string, string>;   // values may reference instance secrets: "Bearer {{secret.BANK_TOKEN}}"
  body?: unknown;
  into?: HookMapping;                 // map the JSON or CSV response into a collection, same config as hooks
};

type SampleAction = {
  kind: "sample";
  prompt: string;                     // the instructions
  context?: Array<{ collection: string; where?: unknown[]; orderBy?: string; limit?: number }>; // data appended to the prompt
  modelTier?: "quick" | "default" | "complex";
  write: { doc: string; schema?: object }; // path template, e.g. "reports/{{date}}"
};

type Run = { id: string; jobId: string; startedAt: string; status: "ok" | "error" | "skipped"; error?: string; wrote?: string[] };
```

The evening report, declared with the app:

```json
"jobs": {
  "evening-report": {
    "when": { "cron": "30 21 * * *", "tz": "Europe/Paris" },
    "action": {
      "kind": "sample",
      "modelTier": "default",
      "prompt": "Write a short, direct evening report on today's habits. Return JSON {title, body, score}.",
      "context": [{ "collection": "checkins", "where": [["date", "==", "{{date}}"]] }, { "collection": "habits" }],
      "write": { "doc": "reports/{{date}}", "schema": { "type": "object", "required": ["title", "body"] } }
    },
    "notify": { "title": "{{result.title}}", "url": "/#reports" }
  }
}
```

Guarantees and non-guarantees (the shape of StackForge's `schedule` contract):

| Id       | Statement                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JOB-01   | A run never starts before its due time.                                                                                                                     |
| JOB-02   | Each run has a unique `runId`, available as `{{run.id}}`; writes of a sample job use it as idempotency key, so a run executed twice writes once.          |
| JOB-03   | A job writes with level `admin` on its own app, under the app's rules and schemas, and never into another app.                                             |
| JOB-04   | Every run, success or failure, is recorded (last 100 per job) and visible in `artefact_logs` and the hub.                                                       |
| JOB-N1   | A run may start late (seconds to a minute; more if the account is throttled) and may, rarely, run twice. Make actions idempotent.                          |
| JOB-N2   | A run missed while the instance was unavailable is not replayed beyond the latest due occurrence.                                                          |

Mechanism (for `realtime.md` and the architecture to settle): one Durable Object alarm per app set to the next due run, plus one Cron Trigger every few minutes on the Worker as a safety net that re-arms alarms.

Limits: 20 jobs per app; minimum interval 5 minutes for `fetch`, 15 minutes for `sample` (proposal); a run lasts at most 60 s; a `fetch` response at most 5 MB.

`{{ }}` templates: `date` (YYYY-MM-DD in the job's zone), `now`, `run.id`, `result.<field>` (in `notify`, from a sample result), `secret.<NAME>` (in `headers` only, never in bodies written to data or logs).

## 14. Errors

Every rejection is a `ArtefactError`:

```ts
class ArtefactError extends Error {
  code: ArtefactErrorCode;
  capability: string;     // "db", "sample"…
  retryable: boolean;
  details?: { path?: string; field?: string; retryAfterMs?: number };
  text?: string;          // sample: partial or raw answer
}
```

Branch on `code`, never on `message`. Treat an unknown code as `unavailable`.

| Code                  | Where                      | Meaning                                                                                       | What the page does                                    | Artifacts |
| --------------------- | -------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------- |
| `invalid_argument`    | all                        | Bad path, body, query, schema violation, write below the rules, `update` on a missing doc.   | Fix the call; retrying cannot succeed.                | yes       |
| `conflict`            | db                         | An `ifVersion` or `ifAbsent` precondition failed.                                             | Read again, decide, write again.                      | **new**   |
| `read_only`           | db, assets, schedule       | The page was opened read-only (a preview).                                                    | Disable inputs (`artefact.app.readonly`).               | **new**   |
| `resource_exhausted`  | db, room                   | A per-page budget: call rate, 64 listeners, query scan.                                       | Slow down, subscribe to less, narrow the query.       | yes       |
| `quota_exceeded`      | db, assets, sample         | A cap is full: documents, storage, daily tokens. The message names which.                     | Tell the viewer; retrying cannot succeed.             | yes       |
| `rate_limited`        | sample, notify             | Too many calls; `details.retryAfterMs` when known.                                            | Back off once; never loop.                            | yes (sample) |
| `unavailable`         | all                        | Transient. Verbs: retry once after a short random delay. Listeners recover by themselves.    | Retry once.                                           | yes       |
| `revoked`             | db, room                   | The session ended or the app, import or capability was removed while the page ran.          | Render the degraded state; `artefact.on("signedout")`.  | yes       |
| `not_granted`         | sample, dictation, notify, room | The viewer or the owner refused.                                                         | Hide the feature for this visit.                      | yes       |
| `dismissed`           | dictation, notify          | The prompt was closed without an answer.                                                      | May retry on a later click.                           | yes (dictation) |
| `unsupported`         | sample, dictation, notify  | This browser or model cannot do it (tools on a model without tool use).                      | Hide the feature.                                     | **new**   |
| `unsupported_type`    | assets                     | File type refused.                                                                             | Show the message; never repackage.                    | yes       |
| `invalid_output`      | sample.json                | The answer did not parse or validate; raw text in `text`.                                     | Show a fallback.                                      | **new**   |
| `aborted`             | sample                     | The `signal` aborted.                                                                          | Nothing.                                              | implied   |
| `capability_disabled` | all                        | Declared, but the runtime serving the page cannot run it.                                     | Hide the feature.                                     | yes       |

The runtime reports every unhandled rejection and `window.onerror` of the page, with the code and a stack, to the app's log (`artefact_logs`, mcp.md §4.10), without document contents. A page opts out with `"logs": { "errors": false }` in `artefact.json`.

## 15. Versioning of the contract

Like artifacts, a page runs against a **runtime contract** with a version. artefact versions it with semver:

| Part     | Changes when                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------- |
| `MAJOR`  | A capability, member, code or guarantee is removed or changes meaning. Pages must be migrated.          |
| `MINOR`  | Something is added (a capability, an option, a code). Old pages keep working.                           |
| `PATCH`  | A fix that changes no documented behaviour.                                                             |

- `artefact.json` states `"runtime": "1.2"`: the lowest minor this app needs. The instance serves its newest `1.x.y` at or above it. If it has none (an older instance), a write of that `artefact.json` is refused with `RUNTIME_UNSUPPORTED`.
- An instance serves the current major and the previous one for at least 12 months after a new major ships. A page on a dropped major is served without capabilities and with a banner; `artefacts_list` flags it.
- `artefact.version.runtime` is the exact runtime served, `artefact.version.contract` the `MAJOR.MINOR` it implements.
- The runtime script URL carries its version (`/_artefact/runtime/1.2.3.js`) and is cached immutably; the HTML is not cached by the CDN, so a runtime update reaches pages on their next load.
- The contract (this document, the JSON Schema, the TypeScript types in `@artefact/sdk`) is published with each artefact release; `CHANGELOG.md` lists contract changes separately.

## 16. Compatibility with artifacts (`window.claude`)

The runtime also defines `window.claude = { use }`, the same function as `artefact.use`, so a LifeOS-style page runs unchanged:

```js
const db = window.claude && window.claude.use ? await window.claude.use("db") : null;
```

| Artifact capability          | Under artefact                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `db`                         | Supported. Every artifact member works; artefact adds members (§19). Leases (`acquire`) are **not** in v1. |
| `room`                       | Supported. `sendToClaudeSession` and `canSendToClaudeSession` are absent (`canSend…` resolves `"unavailable"`). |
| `user`                       | Supported, without `search()` and the `email` scope in v1.                                           |
| `sample`                     | Supported; `model` and `effort` options are ignored, `modelTier` applies.                            |
| `assets`, `downloads`, `dictation` | Supported.                                                                                    |
| `artifact` / `self`          | `null` in v1 (open question: map to a reserved document).                                             |
| `comments`, `mcp`, `files`, `tts`, `desktop`, `ui` | `null`. A page must already handle `null`.                                      |

The artifact declaration (made with `declare_capabilities`) becomes the `capabilities` object of `artefact.json` as it is: same names, same settings, same rules. Moving an artifact to artefact needs no special tool (mcp.md §4.17): the assistant copies the page and declaration with `files_write`, and the data by reading it with the artifact's `db_list` and writing it with `data_write`.

## 17. Testing locally: the mock runtime

`@artefact/sdk` ships a mock runtime that implements the whole contract in memory, with the same rule engine and schema validator as the Worker. No instance and no network are needed.

Run an app folder in a browser:

```bash
bunx artefact dev ./habits            # serves the folder with the mock runtime injected, http://localhost:5173
bunx artefact dev ./habits --seed seed.json --as interact --offline-after 10s
bunx artefact dev ./habits --remote   # same folder against the instance: each save writes the live app, one history entry per save (needs `artefact login`)
```

`artefact dev` reads `artefact.json`, serves the files, injects the mock instead of `/_artefact/runtime`, and opens a side panel: documents (editable), listeners, room peers (add a fake peer), sample calls (stub answers), jobs (run now), and switches for offline, latency, level and denied capabilities.

In tests (Vitest with happy-dom, or Playwright):

```ts
import { createMockRuntime } from "@artefact/sdk/mock";
import manifest from "../artefact.json";

const rt = createMockRuntime({
  manifest,                                   // capabilities, rules and schemas enforced as in production
  seed: { "habits/h1": { name: "Read 20 min" } },
  user: { id: "u_owner", name: "Owner", level: "owner" },
  sample: (input) => ({ text: "Good day." }), // or rt.sample.respondTo(/report/, {...})
  now: "2026-12-13T09:00:00+01:00",
});
rt.install(window);                           // defines window.artefact and window.claude
await import("../app.js");
await rt.settle();                            // every pending snapshot and write delivered

document.querySelector("[data-habit=h1]")!.click();
await rt.settle();
expect(rt.db.dump()["checkins/h1_2026-12-13"]).toMatchObject({ habit: "h1", done: true });

rt.offline();                                 // writes queue, listeners get fromCache
rt.deny("sample");                            // use("sample") resolves null on the next load
rt.failNext("db", "conflict");                // inject one error
```

The mock can also inject the non-guarantees: delayed delivery, a duplicated job run, a dropped room message (`createMockRuntime({ chaos: true })`), as StackForge's Anvil does in its dev profile.

## 18. Complete example: a habit tracker

Two files. `artefact.json`:

```json
{
  "$schema": "/_artefact/schema/app-1.json",
  "name": "habits",
  "title": "Habits",
  "runtime": "1.0",
  "capabilities": {
    "db": { "rules": [{ "path": "", "read": "view", "write": "interact" }] },
    "user": {},
    "notify": {}
  },
  "collections": {
    "habits": { "schema": { "type": "object", "required": ["name"], "properties": { "name": { "type": "string", "maxLength": 80 } } } },
    "checkins": { "indexes": [["date"]] }
  },
  "jobs": {
    "reminder": {
      "when": { "cron": "0 21 * * *", "tz": "Europe/Paris" },
      "action": { "kind": "sample", "modelTier": "quick",
        "prompt": "One sentence reminding which habits are not done today. Return JSON {text}.",
        "context": [{ "collection": "habits" }, { "collection": "checkins", "where": [["date", "==", "{{date}}"]] }],
        "write": { "doc": "reminders/{{date}}" } },
      "notify": { "title": "Habits", "body": "{{result.text}}" }
    }
  },
  "pwa": { "short_name": "Habits", "icon": "icon.svg", "theme_color": "#0b0b0c", "background_color": "#0b0b0c" }
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Habits</title>
  <style>
    body { font: 16px/1.4 system-ui; margin: 0; padding: env(safe-area-inset-top) 16px 16px; background: #0b0b0c; color: #eee; }
    li { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #222; }
    button { font: inherit; } .done { color: #f97316; } #note { color: #888; }
  </style>
</head>
<body>
  <h1>Today</h1>
  <p id="note">Loading…</p>
  <ul id="list"></ul>
  <form id="add"><input id="name" placeholder="New habit" maxlength="80" /> <button>Add</button></form>
  <button id="push" hidden>Evening reminder</button>
  <script type="module">
    const $ = (id) => document.getElementById(id);
    const today = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local
    const state = { habits: [], done: new Map() };        // done: habitId -> snapshot

    const db = await artefact.use("db");
    if (!db) { $("note").textContent = "Sign in to see your habits."; throw 0; }
    if (artefact.app.readonly) $("add").hidden = true;

    const timer = setTimeout(() => ($("note").textContent = "Can't reach your data yet."), 10000);
    const loaded = (snap) => { if (!snap.metadata.fromCache) { clearTimeout(timer); $("note").textContent = ""; } };

    db.collection("habits").orderBy("name").onSnapshot((s) => {
      state.habits = s.docs; loaded(s); render();
    }, (e) => ($("note").textContent = `Error: ${e.code}`));

    db.collection("checkins").where("date", "==", today).onSnapshot((s) => {
      state.done = new Map(s.docs.map((d) => [d.data().habit, d])); loaded(s); render();
    });

    function render() {
      $("list").replaceChildren(...state.habits.map((h) => {
        const li = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = h.data().name;                 // data, never markup
        const btn = document.createElement("button");
        const done = state.done.has(h.id);
        btn.textContent = done ? "Done" : "Mark";
        btn.className = done ? "done" : "";
        btn.disabled = artefact.app.readonly;
        btn.onclick = () => toggle(h.id);
        li.append(name, btn);
        return li;
      }));
    }

    async function toggle(habitId) {
      const ref = db.doc(`checkins/${habitId}_${today}`);
      try {
        if (state.done.has(habitId)) await ref.delete();
        else await ref.set({ habit: habitId, date: today, at: db.ops.serverTime() });
      } catch (e) { $("note").textContent = e.code === "conflict" ? "Changed elsewhere, try again." : "Not saved."; }
    }

    $("add").onsubmit = async (ev) => {
      ev.preventDefault();
      const name = $("name").value.trim();
      if (!name) return;
      $("name").value = "";
      await db.collection("habits").add({ name }).catch((e) => ($("note").textContent = e.message));
    };

    db.onSyncError((e) => ($("note").textContent = `An offline change to ${e.path} was not saved (${e.code}).`));

    const notify = await artefact.use("notify");
    if (notify && (await notify.status()) === "default") {
      $("push").hidden = false;
      $("push").onclick = async () => { $("push").hidden = (await notify.enable()) === "granted"; };
    }
  </script>
</body>
</html>
```

What the example shows: `use()` with a `null` branch; one listener per query, created once; a 10-second loading limit cleared by the first non-cached snapshot; `textContent` for data; one document per habit and day so two devices never overwrite each other's list; no starter data written on load; a read-only preview; offline replay errors; notifications asked from a click; a job declared in the manifest that writes a document and notifies.

## 19. Divergences from artifacts

Each line is a decision to record in `decisions/` before implementation.

| Divergence                                             | Why                                                                                                   |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Own origin per app, top level, no iframe               | Isolation between apps, PWA install per app, direct browser APIs (§2).                                |
| `snap.version`, `snap.updatedAt`; `ifVersion`, `ifAbsent` on writes | The assistant and the API must not overwrite unread data; pages get the same tool. Replaces `acquire` leases for "claim once". |
| `db.batch()`                                           | Atomic multi-document writes; artifacts' page SDK has none (their MCP `db_write` does).              |
| `db.ops` field operators                               | Counters and timestamps from several devices without read-modify-write.                              |
| `startAfter`                                           | Paging large collections (finance transactions).                                                     |
| `db.app(alias)` with exports and imports               | Cross-app views, explicit on both sides.                                                             |
| Persistent offline write queue and `onSyncError`       | An installed app must keep working offline across reloads.                                           |
| `_`-prefixed top-level collections reserved            | Room for instance data without a second store.                                                       |
| `notify`, `schedule`                                   | What artifacts lack (brief, "Where it comes from").                                                  |
| No `acquire` lease in v1                               | `ifAbsent` and `ifVersion` cover the cases with less machinery. Revisit if a page needs a turn lock. |
| `sample` without consent prompt, routed to owner's key | One owner, own key.                                                                                  |

## 20. Open questions

1. **Trial mode on `workers.dev`**: keep it at all, or require a custom domain from the first deploy?
2. **Guests**: sign-in method, and whether `sample`, `notify` and `schedule` are ever available to them.
3. **`artifact` capability** (page remembers state without `db`): map to a reserved document, or leave `null`?
4. **JSON Schema subset** enforced on writes, and whether schema changes validate existing documents.
5. **Room and the assistant**: should an MCP session join an app's room as `kind: "agent"` (artifacts admit the publishing session)? It needs a tool or an MCP resource subscription.
6. **Server-side dictation**: a fallback through Workers AI speech recognition for Firefox and iOS home-screen apps, at the cost of audio passing through the instance.
7. **Refused `room.emit`**: how a page learns a topic is not writable for it.
8. **Indexes**: generated columns in Durable Object SQLite per declared index, or a single JSON table with expression indexes; to settle in `data-model.md`.
9. **Limits**: every figure marked proposal, to measure on a real account.
