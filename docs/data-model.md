# artefact data model

> Status: proposal (December 13, 2026), to be validated. It derives from [`brief.md`](brief.md) and [`ARCHITECTURE.md`](ARCHITECTURE.md). Storage choices are argued in [DEC-0001](decisions/DEC-0001-storage.md). The document store copies the Claude artifact `db` capability (runtime contract 0.2.110) wherever it can; each divergence is named.

## Concepts

artefact stores **artefacts** typed by a **kind**; in v1 the only kind is `app`, and this document describes it ([`concept.md`](concept.md), [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md)). The registry, the store and the version table are generic already, so later kinds add rows and collections, not tables per kind. In the diagram and the tables below, APP is an artefact of kind `app`.

```mermaid
erDiagram
  INSTANCE ||--o{ SPACE : has
  SPACE ||--o{ APP : holds
  INSTANCE ||--o{ APP : hosts
  INSTANCE ||--o{ TOKEN : issues
  APP ||--o{ VERSION : has
  VERSION ||--o{ FILE : lists
  VERSION ||--|| MANIFEST : "declares (artefact.json)"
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
| Instance | One deployment of artefact: one owner, one base domain, its settings | D1 `instance` |
| Space | A container of artefacts with its own members; v1 has one implicit space | D1 `spaces` |
| Artefact (kind `app`) | A named, versioned set of files with its own data and origin | D1 `artefacts` |
| Version | An immutable snapshot of an app's files and manifest; the draft is the one mutable version | D1 `versions` |
| File | A path in a version pointing to content by hash | D1 (file map in `versions`), R2 (content) |
| Collection | A path with an odd number of segments; exists while it has documents | `ArtefactStore` SQLite (implicit) |
| Document | A JSON object at a path with an even number of segments, with a version | `ArtefactStore` SQLite `documents` |
| Rule | A minimum level for reading or writing a path and what is below it | `artefact.json` of the served version |
| Capability | A named power a page asks for with `use(name)`, declared in `artefact.json`, granted by the owner when it costs or exposes | `artefact.json`, D1 `grants` |
| Principal | Who acts: owner, agent (`agt_…`, one per MCP client and grantor), token, job; later guests and `anon` ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)) | D1 `principals` |
| Token | A credential for the API: API token, OAuth grant, app session | D1 `tokens`, `sessions`; KV (OAuth) |
| Job | A scheduled declared action of an app | `ArtefactStore` SQLite `jobs` |
| Event | A record of something that happened: a document change (change feed), an app log line, an audit entry | `ArtefactStore` `changes`, `events`; D1 `audit` |

## Fields

Ids are prefixed ULIDs (`art_01J…`), sortable by creation. Times are integers in milliseconds since the epoch (UTC).

### Instance (D1 `instance`, one row)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `ins_…` |
| `base_domain` | text, null | null in path mode |
| `owner_id` | text | `usr_…` |
| `settings` | JSON | model per tier, allowed models, default `sample` budget, document cap per app, retention of the change feed |
| `created_at` | integer | |
| `schema_version` | integer | last applied D1 migration (also tracked by wrangler) |

Owner credentials: `passkeys(id, owner_id, credential_id, public_key, sign_count, transports, name, created_at, last_used_at)` and `recovery_codes(hash, used_at)`.

### Artefact (D1 `artefacts`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `art_…`; the `ArtefactStore` key. Never changes |
| `kind` | text | `app` in v1; later kinds per [`concept.md`](concept.md#5-catalogue-of-kinds) |
| `kind_version` | integer | version of the kind's content format, for its `migrate` step |
| `space_id` | text | the implicit `Personal` space in v1 |
| `folder_id` | text, null | unused by the hub in v1 |
| `slug` | text, unique | host label; can be renamed (old slug redirects for 30 days) |
| `name` | text | from `artefact.json`, else the slug |
| `served_version` | integer, null | null until the first publish |
| `template` | text, null | template it was created from |
| `created_at`, `updated_at` | integer | |
| `deleted_at` | integer, null | soft delete; data kept 30 days, then the `ArtefactStore` is wiped (`deleteAll`) and the row removed |

### Version (D1 `versions`)

| Field | Type | Notes |
| --- | --- | --- |
| `artefact_id` | text | |
| `n` | integer | 1, 2, 3…; `0` is the draft |
| `status` | text | `draft` (n = 0, mutable) or `published` (immutable) |
| `files` | JSON | `{ "<path>": { "hash": "<sha256 hex>", "size": 1234, "type": "text/html" } }` |
| `manifest` | JSON | parsed `artefact.json` (also present as a file), validated by the contract schema at publish |
| `note` | text | publish message (from MCP or hub) |
| `created_at`, `created_by` | | `created_by` is a principal id |
| `parent` | integer, null | the version the draft was started from |
| `type` | text | `files` (draft and published file sets, the only type in v1); `checkpoint` for records and text kinds later, pointing at a snapshot in R2 ([DEC-0007](decisions/DEC-0007-collaboration-model-per-kind.md)) |

`PRIMARY KEY (artefact_id, n)`. Publishing copies the draft row to `n = max + 1` with `status = published`, sets `artefacts.served_version`, and leaves the draft as it is, so the next edit starts from what was published. Rollback only changes `served_version`.

### File (R2 and the file map)

| Field | Where | Notes |
| --- | --- | --- |
| path | version file map | `index.html` required; `[A-Za-z0-9._/-]`, no `..`, at most 200 files per version |
| hash | file map, R2 key `files/<sha256>` | content-addressed: two versions sharing a file store it once |
| size | file map | at most 10 MiB per file, 50 MiB per version (artefact limits, below Workers' request body limit) |
| type | file map | from the extension; served as `Content-Type` |

The hourly housekeeping deletes `files/*` objects that no version of any live app references and that are older than 24 hours (an upload in progress is not yet referenced).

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
| `changes` | `seq` (integer primary key), `path`, `collection`, `op` (`put`, `delete`), `version`, `at`, `actor`, `on_behalf_of`, `session`, `surface` | the change feed: resume cursor for sockets ([`realtime.md`](realtime.md)), audit of data edits |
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
| App session | D1 `sessions` (kind `app`) | the same plus `artefact_id`, `host` (served, version or draft host) |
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
| `source` | text | `manifest` (declared in `artefact.json`, follows the served version) or `api` (made by MCP or the hub) |

`job_runs`: `id` (`<job>:<scheduled time>`, the idempotency key), `started_at`, `ended_at`, `status`, `detail`; last 200 per job.

### Event

| Kind | Where | Retention |
| --- | --- | --- |
| Document change | `ArtefactStore` `changes` | 7 days or 50,000 rows, whichever is larger in time (setting) |
| App log | `ArtefactStore` `events` | last 5,000 rows |
| Audit (publish, rollback, grant, token, sign-in, export, restore) | D1 `audit` (`id`, `at`, `actor`, `on_behalf_of`, `session`, `surface`, `action`, `artefact_id`, `detail`) | 1 year |
| Usage (`sample` tokens, requests) | D1 `usage` (`artefact_id`, `day`, `metric`, `value`) | 1 year |

## Storage mapping

```mermaid
flowchart TB
  subgraph D1["D1 artefact-registry"]
    I[instance · passkeys · recovery_codes]
    A[apps · versions · grants]
    T[sessions · handoff_codes · tokens · oauth_clients]
    U[audit · usage]
  end
  subgraph DOs["ArtefactStore (one per app, SQLite)"]
    DOC[documents · tombstones]
    CH[changes]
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

The line between D1 and the `ArtefactStore`: **what one app's page touches on its hot path is in its `ArtefactStore`; what spans apps or is about the instance is in D1.** A page load reads D1 once (app, version, grants; cached per isolate) and then talks only to its `ArtefactStore`. MCP and API data calls go Worker to `ArtefactStore` by RPC.

Why not everything in D1, or everything in Durable Objects: [DEC-0001](decisions/DEC-0001-storage.md).

## Writes, versions and concurrency

Every write goes through `ArtefactStore.write(ops, principal, options)`, from the page (over the socket), MCP, the API, hooks and jobs alike.

1. Each op is checked against the rules for the principal's level ([below](#access-rules)).
2. The ops run in one `transactionSync`: all commit or none.
3. Each touched document gets `version + 1`; each op appends a row to `changes` with the next `seq`.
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

## Access rules

Copied from the artifact `db` rules, so an assistant that knows one knows the other.

- **Levels**, lowest to highest: `view` < `interact` < `admin` < `owner`. A principal holds one level per app ([`ARCHITECTURE.md`](ARCHITECTURE.md#principals-and-levels)).
- **A rule** `{ path, read?, write? }` sets the minimum level for reading or writing at `path` and everything below it. A deeper rule overrides a shallower one there, stricter or looser. A level left unset inherits from the nearest rule above.
- **Defaults**: the root is `read: "view"`, `write: "interact"`. With no rule, the owner, MCP grants at `interact` and up and write tokens can write everything; read tokens read everything.
- **Writing implies reading**: a rule's `write` is never below its `read`; the manifest is refused at publish otherwise.
- **`{self}`**: a path ending in `/{self}` names each principal's own subtree under that prefix (`votes/{self}`). Nobody else sees a sibling's subtree unless a rule at the prefix opens it. `{self}` must be the last segment. A rule at the prefix of a `{self}` rule must set both `read` and `write`.
- **`self` as a level**: a level nobody holds, not even the owner; allowed only on the rule at the prefix of a `{self}` rule (`{ path: "signoffs", read: "view", write: "self" }`). `read: "self"` only with `write: "self"`.
- **`data/users/<id>/`** is private per principal by default (an implicit `data/users/{self}` rule), even from the owner, unless a rule at `data/users` opens it.
- **Invisible is non-existent**: a document the principal cannot read is `exists: false` in `get`, absent from queries and from `onSnapshot`. A write below the minimum fails `invalid_argument`. There is no `permission-denied` code.
- At most 64 rules. Paths follow the path grammar below.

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
- **Breaking an export**: removing a collection from `exports` in a new version of the exporter makes the importer's subscriptions end with `revoked`. The hub warns before publishing such a version when an importer exists.

## Limits

Two kinds: artefact's own limits, enforced by the contract and the store (stable, documented), and the platform limits they sit under (to measure).

| Limit | artefact value | Error | Platform limit it sits under |
| --- | --- | --- | --- |
| Document body | 256 KiB serialized, 32 levels deep, a JSON object | `invalid_argument` | DO SQLite maximum string or blob size, believed 2 MB (**UNVERIFIED**) |
| Documents per app | 100,000 (setting; the artifact caps at 25,000) | `quota_exceeded` | |
| Data per app | 1 GiB (setting) | `quota_exceeded` | SQLite storage per Durable Object, believed 10 GB on Workers Paid (**UNVERIFIED**) |
| Ops per write call | 50 | `invalid_argument` | |
| Query | 10 filters, 30 values in `in`, limit 1 to 1000, one `orderBy`; scans at most 20,000 documents without an index | `invalid_argument`, `resource_exhausted` | DO CPU per request (believed 30 s default, **UNVERIFIED**) |
| Subscriptions per page | 64 (LifeOS uses 27) | `resource_exhausted` | |
| Sockets per app | 256 | connection refused (`resource_exhausted`) | Hibernatable sockets per object, believed 32,768 (**UNVERIFIED**) |
| Page write rate | 20 per second per socket, burst 50 | `resource_exhausted` | |
| API and MCP | 10 requests per second per token or grant, burst 30 | HTTP 429 | Workers Rate Limiting binding (exists; limits per key **UNVERIFIED**) or a counter in D1 |
| Ingestion | 1 request per second per hook, burst 10; body 5 MiB; CSV 10,000 rows | HTTP 429, 413 | Worker request body 100 MB (Free and Pro zones) |
| `sample` | daily token budget per app (default 200,000), 10 calls per minute per page | `rate_limited` | Anthropic account limits |
| Files | 200 per version, 10 MiB each, 50 MiB per version | HTTP 413 | |
| Rules | 64 per app | publish refused | |

## Migrations

Three different things migrate.

| What | How | When |
| --- | --- | --- |
| D1 registry schema | SQL files in `apps/worker/migrations/`, applied by `wrangler d1 migrations apply` (D1's built-in tracking) | `artefact deploy`, before the new Worker goes live; additive changes only within a minor version, so the old Worker keeps working during the deploy |
| `ArtefactStore` SQLite schema | An ordered list of SQL steps in `apps/worker/src/app-store/migrations.ts`; the constructor runs the missing ones inside `blockConcurrencyWhile`, recording `schema_version` in `meta` | On the first access of each store after a deploy; every store migrates lazily and independently |
| Durable Object classes | `migrations` in `wrangler.jsonc` (`new_sqlite_classes: ["ArtefactStore"]`), renames and deletions per Cloudflare's rules | With the deploy that adds or renames the class |
| An app's data shape | No server-side migration code. The assistant migrates through MCP: an export first (a snapshot in R2, from the hub, the CLI `artefact export --app <name>` or `POST /api/v1/apps/{app}/export`), then `data_query` and `data_write` batches with `ifVersion`, then `artefact_publish` of the page that reads the new shape. Pages should read old shapes tolerantly | When an app changes |

**Restoring an app's data**: a restore (hub or CLI, owner only, not an MCP tool) loads an export back (replacing the collections it holds, as one write per batch of 50, each recorded in the change feed so open pages update). Durable Object SQLite also offers point-in-time recovery (`getBookmarkForTime`, `onNextSessionRestoreBookmark`, 30 days, as documented in 2025; **UNVERIFIED** for December 2026); the hub may expose it as "restore this app's data to a time", with the warning that it rewinds everything in the store, change feed included, and forces every open page to reload its snapshots.

## After v1

The general model in [`concept.md`](concept.md) adds, without changing the tables above:

| Addition | Where | Phase |
| --- | --- | --- |
| `members`, `share_links`, `notifications`, more `spaces` ([DEC-0010](decisions/DEC-0010-people-and-sharing.md)) | D1 | v2 |
| Comments as documents of the reserved `_comments` collection, live like any data | `ArtefactStore` | v2 |
| Schemas and saved views of databases (`_schema`, `_views`) | `ArtefactStore` | v2 |
| `links` (mentions, embeds, data links) for backlinks ([DEC-0011](decisions/DEC-0011-embeds-and-data-links.md)) | D1 | v2 |
| Yjs updates and snapshots for `text` kinds | `ArtefactStore` table, snapshots in R2 | v3 |
| Full-text index from each kind's `toText` (FTS5 in D1, **UNVERIFIED**) | D1 | v3 |

Exports and imports (above) apply to any artefact with a store, not only apps.
