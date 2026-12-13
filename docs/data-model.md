# artefact data model

> Status: proposal (December 13, 2026), to be validated. It derives from [`brief.md`](brief.md) and [`ARCHITECTURE.md`](ARCHITECTURE.md). Storage choices are argued in [DEC-0001](decisions/DEC-0001-storage.md); the change history replaces versions per [DEC-0013](decisions/DEC-0013-change-history-not-versions.md), and spaces and folders follow [DEC-0014](decisions/DEC-0014-spaces-and-tree.md). The document store copies the Claude artifact `db` capability (runtime contract 0.2.110) wherever it can; each divergence is named.

## Concepts

artefact stores **artefacts** typed by a **kind**; in v1 the only kind is `app`, and this document describes it ([`concept.md`](concept.md), [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md)). The registry, the store and the history are generic already, so later kinds add rows and collections, not tables per kind. An artefact has one live state and an append-only history of changes; there are no versions, drafts or publish. In the diagram and the tables below, APP is an artefact of kind `app`.

```mermaid
erDiagram
  INSTANCE ||--o{ MEMBER : "has (admin, member)"
  INSTANCE ||--o{ SPACE : has
  MEMBER ||--o{ SPACE : "belongs to (role)"
  SPACE ||--o{ FOLDER : "tree"
  FOLDER ||--o{ FOLDER : "parent of"
  SPACE ||--o{ APP : holds
  FOLDER ||--o{ APP : "contains"
  INSTANCE ||--o{ TOKEN : issues
  APP ||--o{ FILE : "live file map"
  APP ||--|| MANIFEST : "declares (artefact.json)"
  APP ||--o{ CHANGE : "history"
  MANIFEST ||--o{ RULE : contains
  MANIFEST ||--o{ CAPABILITY : declares
  APP ||--o{ GRANT : "owner approved"
  APP ||--o{ COLLECTION : stores
  COLLECTION ||--o{ DOCUMENT : holds
  DOCUMENT ||--o{ COLLECTION : "subcollections"
  APP ||--o{ JOB : schedules
  APP ||--o{ EVENT : logs
```

| Concept | What it is | Lives in |
| --- | --- | --- |
| Instance | One deployment of artefact: one base domain, its members, its settings | D1 `instance` |
| Member | A person of the instance with the instance role `admin` or `member`; the deployer is the first admin | D1 `members` |
| Space | A container of artefacts with its own members and roles: `personal`, `team` or `shared`; v1 has the admin's personal space | D1 `spaces`, `space_members` |
| Folder | A node of the folder tree inside one space | D1 `folders` |
| Artefact (kind `app`) | A named set of files with its own data and origin, one live state, a stable id | D1 `artefacts` |
| File | A path in the artefact's live file map pointing to content by hash | `ArtefactStore` `files` (authoritative), copy in D1 `artefacts.files` for serving; R2 (content) |
| Change | One entry of the artefact's history: actor, summary, diff; append-only | `ArtefactStore` `history` |
| Collection | A path with an odd number of segments; exists while it has documents | `ArtefactStore` SQLite (implicit) |
| Document | A JSON object at a path with an even number of segments, with a version | `ArtefactStore` SQLite `documents` |
| Rule | A minimum level for reading or writing a path and what is below it | the live `artefact.json` |
| Capability | A named power a page asks for with `use(name)`, declared in `artefact.json`, granted by the owner when it costs or exposes | `artefact.json`, D1 `grants` |
| Principal | Who acts: owner, agent (`agt_…`, one per MCP client and grantor), token, job; later guests and `anon` ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)) | D1 `principals` |
| Token | A credential for the API: API token, OAuth grant, app session | D1 `tokens`, `sessions`; KV (OAuth) |
| Job | A scheduled declared action of an app | `ArtefactStore` SQLite `jobs` |
| Event | A record of something that happened: an app log line, an instance-level audit entry (history entries are changes, above) | `ArtefactStore` `events`; D1 `audit` |

## Fields

Ids are prefixed ULIDs (`art_01J…`), sortable by creation. Times are integers in milliseconds since the epoch (UTC).

### Instance (D1 `instance`, one row)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `ins_…` |
| `base_domain` | text, null | null in path mode |
| `owner_id` | text | `usr_…`, the first admin (who deployed); kept for setup and recovery |
| `name` | text | the organisation's name ("EDICIA"): one instance is one organisation, there is no organisation table |
| `settings` | JSON | model per tier, allowed models, default `sample` budget, document cap per app |
| `created_at` | integer | |
| `schema_version` | integer | last applied D1 migration (also tracked by wrangler) |

Owner credentials: `passkeys(id, owner_id, credential_id, public_key, sign_count, transports, name, created_at, last_used_at)` and `recovery_codes(hash, used_at)`.

### Member (D1 `members`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `usr_…`, the principal id of the person |
| `name`, `email` | text, text null | email optional (invitation by link works without it) |
| `role` | text | `admin`, `member` or `guest` (instance role; `guest` from v2) |
| `personal_space_id` | text | created with the member |
| `created_at`, `removed_at` | integer, integer null | |

v1 has one row, the admin.

### Space (D1 `spaces`, `space_members`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `spc_…` |
| `type` | text | `personal` (one per member), `team` (a team of the organisation, created by an admin), `shared` (created by any member) |
| `name` | text | |
| `description` | text | one line, shown on the space home |
| `glyph` | text | one letter, drawn in pixel type |
| `pins` | JSON | artefact ids shown as "Start here" on the space home, set by space admins |
| `created_by` | text | member id |
| `created_at`, `deleted_at` | integer, integer null | |

`space_members(space_id, member_id, role, added_by, added_at)` with `role` one of `viewer`, `commenter`, `editor`, `admin` ([concept.md](concept.md#8-sharing-and-roles)). A personal space has exactly its member, as `admin`. Membership gives the role on every artefact in the space.

### Folder (D1 `folders`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `fld_…` |
| `space_id` | text | a folder never spans spaces |
| `parent_id` | text, null | null at the root of the space |
| `name` | text | unique among siblings |
| `created_at`, `updated_at`, `deleted_at` | | moving a folder changes `parent_id`; a folder with content cannot be deleted |

### Artefact (D1 `artefacts`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `art_…`; the `ArtefactStore` key. Never changes, whatever moves: links, grants, history and audit use it |
| `kind` | text | `app` in v1; later kinds per [`concept.md`](concept.md#5-catalogue-of-kinds) |
| `kind_version` | integer | version of the kind's content format, for its `migrate` step |
| `space_id` | text | required; by default the creator's personal space |
| `folder_id` | text, null | null at the root of the space (the default) |
| `slug` | text, unique | host label; can be renamed (old slug redirects for 30 days); unchanged by moves |
| `name` | text | from `artefact.json`, else the slug |
| `head` | text, null | id of the last change to the content (`chg_…`); null for an empty artefact. Cache key for serving |
| `files` | JSON | copy of the live file map, `{ "<path>": { "hash": "<sha256 hex>", "size": 1234, "type": "text/html" } }`, written by the `ArtefactStore` after each file change |
| `template` | text, null | template it was created from |
| `created_by`, `created_at`, `updated_at` | | |
| `deleted_at` | integer, null | soft delete; data kept 30 days, then the `ArtefactStore` is wiped (`deleteAll`) and the row removed |

There is no `versions` table and no draft ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)). The `ArtefactStore` is authoritative for the file map; D1 holds a copy so a page load needs one D1 read (cached per isolate by `head`). If the copy fails to update, the next change or the hourly housekeeping repairs it from the store.

### File (R2 and the file map)

| Field | Where | Notes |
| --- | --- | --- |
| path | file map (`ArtefactStore` `files`: `path`, `hash`, `size`, `type`, `updated_at`, `updated_by`) | `index.html` required; `[A-Za-z0-9._/-]`, no `..`, at most 200 files per artefact |
| hash | file map, R2 key `files/<sha256>` | content-addressed: the live map and history entries share stored content |
| size | file map | at most 10 MiB per file, 50 MiB per artefact (artefact limits, below Workers' request body limit) |
| type | file map | from the extension; served as `Content-Type` |

The hourly housekeeping deletes `files/*` objects that no live file map and no history entry references and that are older than 24 hours (an upload in progress is not yet referenced). Since history is kept, past file contents stay in R2 until history is compacted.

### History (`ArtefactStore` `history`)

One row per change, append-only, whatever changed: files, documents, text, or metadata (title, move, sharing, rules, capabilities, jobs). A write call is one change, however many ops it holds.

| Column | Type | Notes |
| --- | --- | --- |
| `seq` | integer primary key | store-wide order; also the resume cursor of sockets ([`realtime.md`](realtime.md)) |
| `id` | text | `chg_…`; the id agents pass as `baseChange` |
| `at` | integer | |
| `actor`, `on_behalf_of`, `session`, `surface` | text | person or agent, the person a delegated agent acts for, MCP session, `page` / `hub` / `mcp` / `api` / `hook` / `job` |
| `target` | text | `files`, `records`, `text` or `meta` |
| `summary` | text | one line, written by the store ("changed index.html; updated 3 documents in `meals`") |
| `diff` | JSON | `files`: per path `{ op, before: hash \| null, after: hash \| null, patch?: unified diff }` (no patch for binary files); `records`: per document `{ path, op, version, before: { field: value }, after: { field: value } }` (changed fields only); `text`: block-level diff and the Yjs update; `meta`: `{ field, before, after }` (a move is `{ space_id, folder_id }` before and after) |
| `restores` | text, null | for a restore, the change it undoes or returns to |
| `size` | integer | bytes of the row |

Retention: kept, not pruned ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)). Compaction (merging consecutive page-write entries of one actor, dropping field detail older than a year) is designed only if size requires it. Instance-level actions with no artefact (sign-in, tokens, members) go to D1 `audit`; moves and restores go to both the artefact's history and D1 `audit`.

### Collection and document (`ArtefactStore` SQLite)

A collection has no row of its own: it is the set of documents whose `collection` column equals its path, exactly like artifact paths ("no need to pre-create a collection").

| Column of `documents` | Type | Notes |
| --- | --- | --- |
| `path` | text, primary key | `meals/m_01`, `boards/b1/columns/c2` |
| `collection` | text | the path without its last segment (`meals`, `boards/b1/columns`) |
| `doc_id` | text | the last segment |
| `data` | text (JSON) | the body, a JSON object |
| `version` | integer | 1 at creation, +1 per write; never reused, even after delete and re-create (kept in `tombstones`) |
| `size` | integer | bytes of `data` |
| `created_at`, `updated_at` | integer | |
| `updated_by` | text | principal id |

Indexes: `(collection, doc_id)`; declared field indexes as SQLite expression indexes, `CREATE INDEX ix_meals_date ON documents(collection, json_extract(data, '$.date')) WHERE collection = 'meals'` (partial expression indexes on `json_extract` in Durable Object SQLite: expected to work since it is SQLite, **UNVERIFIED**).

A query is `SELECT … FROM documents WHERE collection = ? AND <filters on json_extract(data, '$.field')> ORDER BY … LIMIT …`. The filters and `orderBy` are the artifact's: up to 10 `where` (`==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not-in` with at most 30 values, `array-contains`), one `orderBy` on a top-level field (missing field sorts last), `limit` 1 to 1000, document id order by default. `packages/core` turns a query into SQL for the store and into a predicate plus comparator for the page (latency compensation and offline), so both sides agree on matching and order.

Other tables of an `ArtefactStore`:

| Table | Columns | Role |
| --- | --- | --- |
| `meta` | `key`, `value` | `schema_version`, `artefact_id`, `seq` high-water mark |
| `files` | `path`, `hash`, `size`, `type`, `updated_at`, `updated_by` | the live file map (`files` content model) |
| `history` | see History | every change, append-only; resume cursor for sockets ([`realtime.md`](realtime.md)) and the audit of the artefact |
| `tombstones` | `path`, `version`, `deleted_at` | last version of deleted documents, so a re-create continues the count and `ifVersion` stays meaningful |
| `subscriptions` | `conn_id`, `sub_id`, `spec` (JSON), `cursor` | survive hibernation |
| `leases` | `path`, `holder`, `expires_at` | `acquire` |
| `jobs`, `job_runs` | see Job | |
| `events` | `id`, `at`, `kind`, `level`, `message`, `detail` (JSON) | app log ring: SDK errors, hook deliveries, job runs; last 5,000 rows |
| `idempotency` | `key`, `result` (JSON), `at` | 24 hours |
| `sample_cache` | `key`, `result`, `expires_at` | 5 minutes |

### Rule

A rule is `{ path, read?, write? }` in `artefact.json` under `db.rules`. See [Access rules](#access-rules).

### Capability and grant

Declared in `artefact.json`:

```json
{
  "name": "LifeOS",
  "icon": "icon.png",
  "capabilities": {
    "db": { "rules": [], "indexes": [{ "collection": "meals", "field": "date" }], "exports": [] },
    "user": {},
    "sample": {},
    "room": { "topics": {} }
  },
  "hooks": [],
  "jobs": []
}
```

The JSON shape is the contract's `ManifestSchema`, specified field by field in [`sdk.md`](sdk.md) §4, which is authoritative for the manifest. A capability absent from `artefact.json` makes `use(name)` resolve `null`, as an undeclared artifact capability does.

D1 `grants`: `artefact_id`, `capability` (`sample`, `net`, `import:<app>/<collection>`, `hook:<name>`, `job:<name>`), `detail` (JSON, for example the hosts of `net`), `granted_at`, `revoked_at`.

### Token

| Kind | Table | Fields |
| --- | --- | --- |
| Owner session | D1 `sessions` | `id`, `hash`, `owner_id`, `created_at`, `expires_at`, `last_seen_at`, `user_agent` |
| App session | D1 `sessions` (kind `app`) | the same plus `artefact_id`, `host` (the artefact's one origin) |
| Hand-off code | D1 `handoff_codes` | `hash`, `artefact_id`, `host`, `return_to`, `expires_at` (60 s), `used_at` |
| API token | D1 `tokens` | `id`, `hash`, `name`, `scopes` (JSON), `created_at`, `expires_at`, `last_used_at`, `revoked_at` |
| OAuth grant | KV, managed by `workers-oauth-provider` | client, scopes, `props` (apps, level); mirrored in D1 `oauth_clients` (client id, name, last use) for the hub's list |

### Job (`ArtefactStore` `jobs`)

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `name` | text | `name` unique in the app |
| `schedule` | text | cron expression, or `at:<ISO date>` for once |
| `tz` | text | IANA zone |
| `action` | JSON | `{ kind: "sample" \| "http" \| "write", … }` ([`ARCHITECTURE.md`](ARCHITECTURE.md#jobs)) |
| `level` | text | `admin` on its own app ([`sdk.md`](sdk.md) §1) |
| `enabled` | integer | |
| `next_run`, `last_run` | integer | |
| `last_status` | text | `ok`, `error: <message>` |
| `source` | text | `manifest` (declared in `artefact.json`, follows the live manifest) or `api` (made by MCP or the hub) |

`job_runs`: `id` (`<job>:<scheduled time>`, the idempotency key), `started_at`, `ended_at`, `status`, `detail`; last 200 per job.

### Event

| Kind | Where | Retention |
| --- | --- | --- |
| Change (files, documents, text, metadata) | `ArtefactStore` `history` | kept; compaction later if needed |
| App log | `ArtefactStore` `events` | last 5,000 rows |
| Audit (move, restore, grant, token, sign-in, export, member and space changes) | D1 `audit` (`id`, `at`, `actor`, `on_behalf_of`, `session`, `surface`, `action`, `artefact_id`, `detail`) | 1 year |
| Usage (`sample` tokens, requests) | D1 `usage` (`artefact_id`, `day`, `metric`, `value`) | 1 year |

## Storage mapping

```mermaid
flowchart TB
  subgraph D1["D1 artefact-registry"]
    I[instance · passkeys · recovery_codes]
    A[artefacts · grants]
    M[members · spaces · space_members · folders]
    T[sessions · handoff_codes · tokens · oauth_clients]
    U[audit · usage]
  end
  subgraph DOs["ArtefactStore (one per app, SQLite)"]
    DOC[files · documents · tombstones]
    CH[history]
    SUB[subscriptions · leases]
    J[jobs · job_runs]
    E[events · idempotency · sample_cache]
  end
  subgraph R2["R2 artefact-files"]
    F["files/&lt;sha256&gt;"]
    AS["assets/&lt;artefact_id&gt;/&lt;id&gt;"]
    RAW["raw/&lt;artefact_id&gt;/&lt;hook&gt;/&lt;time&gt;"]
    EX["exports/&lt;artefact_id&gt;/&lt;time&gt;.json"]
  end
  KV[("OAUTH_KV")]
```

The line between D1 and the `ArtefactStore`: **what one app's page touches on its hot path is in its `ArtefactStore`; what spans apps or is about the instance is in D1.** A page load reads D1 once (artefact, live file map, grants; cached per isolate by `head`) and then talks only to its `ArtefactStore`. MCP and API data calls go Worker to `ArtefactStore` by RPC.

Why not everything in D1, or everything in Durable Objects: [DEC-0001](decisions/DEC-0001-storage.md).

## Writes, history and concurrency

Every write goes through `ArtefactStore.write(ops, principal, options)`, from the page (over the socket), MCP, the API, hooks and jobs alike.

1. Each op is checked against the rules for the principal's level ([below](#access-rules)).
2. The ops run in one `transactionSync`: all commit or none.
3. Each touched document gets `version + 1`; the call appends one row to `history` with the next `seq` and the field-level patch of every op.
4. After commit, the store fans out to matching subscriptions ([`realtime.md`](realtime.md)).

| Op | Semantics | Page (`db`) | MCP and API |
| --- | --- | --- | --- |
| `set` | replace the whole body, create if absent | `ref.set(data)` | `set` |
| `merge` | deep-merge objects, replace arrays and scalars, create if absent; `{"__delete__": true}` removes a field | (not in the artifact page API) | `merge` |
| `update` | like `merge` but fails if absent (`invalid_argument`) | `ref.update(data)` | `update` |
| `delete` | idempotent; nested documents survive | `ref.delete()` | `delete` |

**Optimistic concurrency** copies the artifact's split:

- **Page writes are last-writer-wins**, as in the artifact page API, with no `ifVersion`. The page sees others' writes live, and LifeOS relies on this behaviour. The SDK sends the version it last saw anyway, and the store records a conflict in the app log when the base was stale, which helps diagnose lost edits without refusing them.
- **MCP and API writes require `ifVersion` on any document that exists**, as artifact `db_write` does. A missing or stale `ifVersion` refuses the whole call and names the op; the caller reads again and resends. A document that does not exist yet takes no `ifVersion`; one that exists and was not read is refused. This protects the owner's data from an agent writing from a stale read.
- `idempotencyKey` (16 to 128 characters) on MCP and API writes returns the first result on a retry.
- `acquire` (lease) is copied from the artifact for the cases that need one writer at a time.

**Divergence**: artefact exposes each document's `version` on the page's snapshots (an addition; the artifact page API does not show it). Pages may pass `{ ifVersion }` (and `{ ifAbsent: true }` on `set`) as an optional second argument to `set`, `update` and `delete`; a failed precondition rejects with the new code `conflict` and writes nothing. Without it they keep last-writer-wins. The exact page surface (`WriteResult`, `WriteBatch`) is in [`sdk.md`](sdk.md).

A stale `ifVersion` from MCP or the API is refused with the same `conflict` code, naming the op.

**File writes** (`files` content model) go through the same store: `ArtefactStore.writeFiles(ops, principal, { baseChange })` checks that no change after `baseChange` touched one of the paths written (otherwise `conflict`, naming the paths and the later changes), validates `artefact.json` when the call touches it (an invalid manifest refuses the whole call), writes the new contents to R2 by hash, updates `files`, appends one `history` row with a text diff per file, then updates D1 `artefacts.files` and `head` and tells open pages that the files changed. The change is live at once; there is no draft and no publish.

**Restore** is a write like any other: the store computes the inverse of a change, or the state as of a change, from `history` (file hashes, field before-values) and applies it as a new change with `restores` set. Undoing one change is refused when a later change touched the same file or field, naming it.

## Access rules

Copied from the artifact `db` rules, so an assistant that knows one knows the other.

- **Levels**, lowest to highest: `view` < `interact` < `admin` < `owner`. A principal holds one level per app ([`ARCHITECTURE.md`](ARCHITECTURE.md#principals-and-levels)).
- **A rule** `{ path, read?, write? }` sets the minimum level for reading or writing at `path` and everything below it. A deeper rule overrides a shallower one there, stricter or looser. A level left unset inherits from the nearest rule above.
- **Defaults**: the root is `read: "view"`, `write: "interact"`. With no rule, the owner, MCP grants at `interact` and up and write tokens can write everything; read tokens read everything.
- **Writing implies reading**: a rule's `write` is never below its `read`; a write of the manifest is refused otherwise.
- **`{self}`**: a path ending in `/{self}` names each principal's own subtree under that prefix (`votes/{self}`). Nobody else sees a sibling's subtree unless a rule at the prefix opens it. `{self}` must be the last segment. A rule at the prefix of a `{self}` rule must set both `read` and `write`.
- **`self` as a level**: a level nobody holds, not even the owner; allowed only on the rule at the prefix of a `{self}` rule (`{ path: "signoffs", read: "view", write: "self" }`). `read: "self"` only with `write: "self"`.
- **`data/users/<id>/`** is private per principal by default (an implicit `data/users/{self}` rule), even from the owner, unless a rule at `data/users` opens it.
- **Invisible is non-existent**: a document the principal cannot read is `exists: false` in `get`, absent from queries and from `onSnapshot`. A write below the minimum fails `invalid_argument`. There is no `permission-denied` code.
- At most 64 rules. Paths follow the path grammar below.
- **`instructions.md` is writable only at `admin`** level, whatever the rules: it is the file agents trust most, so a guest or a form must never be able to change it ([research note](research/holding-artefacts.md) §5.6).

Path grammar (copied): segments of letters, digits and `_ - . ~ : @ +`, never `.` or `..` alone, at most 200 bytes per segment, 1,000 bytes and 16 segments per path; an even number of segments is a document, odd a collection.

Example for LifeOS, where only the owner writes and the evening job writes the coach's message:

```json
{ "db": { "rules": [
  { "path": "", "read": "admin", "write": "owner" },
  { "path": "coach", "read": "admin", "write": "admin" }
] } }
```

Rules are evaluated by `packages/core` in the `ArtefactStore` for every read, query result, snapshot delivery and write. For a query, rules are applied per document after matching: a query over a collection whose rule the principal fails returns nothing rather than an error.

## Cross-app sharing

LifeOS derived tasks from sport sessions and computed a global score across domains. In artefact these may be separate apps. Sharing is declared on both sides and granted by the owner.

```json
// sport/artefact.json
{ "capabilities": { "db": { "exports": [
  { "collection": "sessions", "read": "view" },
  { "collection": "goals", "read": "view", "write": "interact" }
] } } }

// dashboard/artefact.json
{ "capabilities": { "db": { "imports": [
  { "app": "sport", "collection": "sessions" },
  { "app": "sport", "collection": "goals", "write": true }
] } } }
```

- **Read-only by default.** An export without `write` is readable only. An import asks for `write: true` only where the export allows writes.
- **Grant**: each import is a grant (`import:sport/sessions`) the owner approves in the hub on the importing app. Until then `db.app("sport")` resolves the collection as empty and writes fail `not_granted`.
- **Level**: the importing page acts in the exporting app at `min(principal's level, export level)`, and the exporting app's own rules still apply on top. An export cannot open `data/users/`.
- **In the page**: `const sport = db.app("sport")` returns a `db`-like namespace restricted to the imported collections (and their subcollections), with the same `get`, `where`, `onSnapshot`. The SDK opens a second socket to the exporting app's `ArtefactStore` through the importing app's host (`/_artefact/ws?store=sport`); the Worker checks the grant. No store talks to another store; each stays independent.
- **From MCP**: no import is needed; the assistant reads any app it is granted.
- **Breaking an export**: removing a collection from `exports` in a change of the exporter makes the importer's subscriptions end with `revoked`. The write returns a warning naming the importers, and the hub shows it; restoring the change brings the export back.

## Limits

Two kinds: artefact's own limits, enforced by the contract and the store (stable, documented), and the platform limits they sit under (to measure).

| Limit | artefact value | Error | Platform limit it sits under |
| --- | --- | --- | --- |
| Document body | 256 KiB serialized, 32 levels deep, a JSON object | `invalid_argument` | DO SQLite maximum row, string or BLOB size, 8 MB (checked, [research note](research/holding-artefacts.md) §4.1); the 256 KiB cap stays for fan-out and agent context |
| Documents per app | 100,000 (setting; the artifact caps at 25,000) | `quota_exceeded` | |
| Data per app | 1 GiB (setting) | `quota_exceeded` | SQLite storage per Durable Object, 10 GB on Workers Paid (checked) |
| Ops per write call | 50 | `invalid_argument` | |
| Query | 10 filters, 30 values in `in`, limit 1 to 1000, one `orderBy`; scans at most 20,000 documents without an index | `invalid_argument`, `resource_exhausted` | DO CPU per request, 30 s default, configurable to 5 min (checked) |
| Subscriptions per page | 64 (LifeOS uses 27) | `resource_exhausted` | |
| Sockets per app | 256 | connection refused (`resource_exhausted`) | Hibernatable sockets per object, 32,768 (checked) |
| Page write rate | 20 per second per socket, burst 50 | `resource_exhausted` | |
| API and MCP | 10 requests per second per token or grant, burst 30 | HTTP 429 | Workers Rate Limiting binding (exists; limits per key **UNVERIFIED**) or a counter in D1 |
| Ingestion | 1 request per second per hook, burst 10; body 5 MiB; CSV 10,000 rows | HTTP 429, 413 | Worker request body 100 MB (Free and Pro zones) |
| `sample` | daily token budget per app (default 200,000), 10 calls per minute per page | `rate_limited` | Anthropic account limits |
| Files | 200 per artefact, 10 MiB each, 50 MiB per artefact | HTTP 413 | |
| Rules | 64 per app | write refused | |

## Migrations

Three different things migrate.

| What | How | When |
| --- | --- | --- |
| D1 registry schema | SQL files in `apps/worker/migrations/`, applied by `wrangler d1 migrations apply` (D1's built-in tracking) | `artefact deploy`, before the new Worker goes live; additive changes only within a minor version, so the old Worker keeps working during the deploy |
| `ArtefactStore` SQLite schema | An ordered list of SQL steps in `apps/worker/src/app-store/migrations.ts`; the constructor runs the missing ones inside `blockConcurrencyWhile`, recording `schema_version` in `meta` | On the first access of each store after a deploy; every store migrates lazily and independently |
| Durable Object classes | `migrations` in `wrangler.jsonc` (`new_sqlite_classes: ["ArtefactStore"]`), renames and deletions per Cloudflare's rules | With the deploy that adds or renames the class |
| An app's data shape | No server-side migration code. The assistant migrates through MCP: an export first (a snapshot in R2, from the hub, the CLI `artefact export --app <name>` or `POST /api/v1/apps/{app}/export`), then `data_query` and `data_write` batches with `ifVersion`, then `files_write` of the page that reads the new shape. Pages should read old shapes tolerantly | When an app changes |

**Restoring an app's data**: the usual path is the history: `artefact_restore` (or the hub's restore button) undoes a change or returns some collections to their state as of a change, as a new change. For larger accidents, a restore from an export (hub or CLI, admin only, not an MCP tool) loads an export back (replacing the collections it holds, as one write per batch of 50, each recorded in the history so open pages update). Durable Object SQLite also offers point-in-time recovery (`getBookmarkForTime`, `onNextSessionRestoreBookmark`, 30 days, as documented in 2025; **UNVERIFIED** for December 2026); the hub may expose it as "restore this app's data to a time", with the warning that it rewinds everything in the store, history included, and forces every open page to reload its snapshots.

## After v1

The general model in [`concept.md`](concept.md) adds, without changing the tables above:

| Addition | Where | Phase |
| --- | --- | --- |
| More `members` (invitations), teams and shared `spaces` (`type` `team`, `shared`), artefact members, `share_links`, `notifications` ([DEC-0010](decisions/DEC-0010-people-and-sharing.md), [DEC-0014](decisions/DEC-0014-spaces-and-tree.md)) | D1 | v2 |
| Comments as documents of the reserved `_comments` collection, live like any data | `ArtefactStore` | v2 |
| Schemas and saved views of databases (`_schema`, `_views`) | `ArtefactStore` | v2 |
| `links` (mentions, embeds, data links) for backlinks ([DEC-0011](decisions/DEC-0011-embeds-and-data-links.md)) | D1 | v2 |
| Yjs state for `text` kinds; its changes in `history` | `ArtefactStore` | v3 |
| Full-text index from each kind's `toText` (D1 supports FTS5, checked) | D1 | v3 |

Exports and imports (above) apply to any artefact with a store, not only apps.
