# artefact MCP server, HTTP API and ingestion

> Status: proposal (13 December 2026), derived from [brief.md](brief.md) and [sdk.md](sdk.md). Every tool name, schema, limit and code is to be validated and recorded in [decisions/](decisions/) before it is built. Where the MCP specification or a Cloudflare feature is cited, the version to pin is noted; what could not be checked is marked **UNVERIFIED**.

The assistant is artefact's editor. This document is its contract: how it connects, the tools it calls, the resources it reads first, how it builds an app end to end, and the two interfaces that do the same without an assistant: the HTTP API and the ingestion endpoint. Every operation here acts on the same objects as the page SDK (apps, versions, files, collections, documents, rules, jobs, tokens) and goes through the same rule engine and schema validator.

**Artefacts and kinds.** An app is the first kind of artefact ([concept.md](concept.md), [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md)). The tool names are already generic so that later kinds add tools without renaming these: generic `artefact_*` tools work on any artefact, content-model tools (`files_*` for kinds stored as files, `data_*` and `rules_set` for records) work on any kind that uses that model, and kind tools (`slide_set`, `doc_edit`…) come with their kinds. In v1 the only kind is `app`, so every artefact below is an app. Agents are principals of their own, bounded by the person who granted them ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)).

## Contents

1. [Transport](#1-transport)
2. [Authorization](#2-authorization)
3. [Conventions for every tool](#3-conventions-for-every-tool)
4. [Tools](#4-tools)
5. [Resources](#5-resources)
6. [Errors](#6-errors)
7. [Prompts](#7-prompts)
8. [How an assistant builds an app](#8-how-an-assistant-builds-an-app)
9. [HTTP API](#9-http-api)
10. [Ingestion: `POST /in/<app>/<hook>`](#10-ingestion-post-inapphook)
11. [Open questions](#11-open-questions)

---

## 1. Transport

| Property        | Value                                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint        | `https://example.com/mcp` (the hub's origin; never an app origin)                                                                                    |
| Transport       | MCP **Streamable HTTP**: `POST` for requests, optional `GET` for a server-to-client SSE stream, `Mcp-Session-Id` header after `initialize`.           |
| Protocol        | The MCP revision pinned in the release (`2025-06-18` or later; the server answers `initialize` with the revision it implements).                     |
| Server name     | `artefact`, with `serverInfo.version` the instance's release.                                                                                        |
| Capabilities    | `tools` (with `listChanged: false`), `resources` (with `subscribe: true`, `listChanged: true`), `prompts`, `logging`.                                 |
| Instructions    | The `initialize` result carries `instructions`: "Read `artefact://apps/<app>/instructions.md` before changing an app; read `artefact://guide` before writing a page." |
| Local bridge    | `bunx artefact mcp --instance https://example.com` runs a stdio server that forwards to the remote one with a token, for clients without remote MCP.  |

Implementation candidates, to choose in a decision: a stateless handler in the Worker (each `POST` self-contained; sessions only label logs), or Cloudflare's `agents` SDK (`McpAgent`, one Durable Object per session). artefact needs no per-session state beyond the auth context, so stateless is the default proposal.

The legacy HTTP+SSE transport (two endpoints, MCP revision `2024-11-05`) is not served.

## 2. Authorization

The instance is both the **authorization server** and the **resource server**, following the MCP authorization specification (OAuth 2.1).

| Endpoint                                         | Standard                                     |
| ------------------------------------------------ | -------------------------------------------- |
| `/.well-known/oauth-protected-resource`          | Protected Resource Metadata (RFC 9728)       |
| `/.well-known/oauth-authorization-server`        | Authorization Server Metadata (RFC 8414)     |
| `/oauth/register`                                | Dynamic Client Registration (RFC 7591)       |
| `/oauth/authorize`                               | Authorization code with PKCE (`S256` only)   |
| `/oauth/token`                                   | Code exchange and refresh                    |
| `/oauth/revoke`                                  | Token revocation (RFC 7009)                  |

- An unauthenticated `POST /mcp` gets `401` with `WWW-Authenticate: Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource"`; a compliant client discovers the rest from there.
- Clients pass `resource=https://example.com/mcp` (Resource Indicators, RFC 8707); tokens are bound to that audience and refused elsewhere (the HTTP API takes its own tokens, §9).
- Recent MCP revisions add Client ID Metadata Documents as an alternative to dynamic registration (**UNVERIFIED** which revision makes it the recommendation). The server supports dynamic registration in v1 and adds metadata documents when the pinned revision requires them.
- Access tokens last 1 hour; refresh tokens 30 days, rotated on each use, revoked as a family when a used one is replayed.
- A candidate implementation is `@cloudflare/workers-oauth-provider`, which implements this flow on Workers; it stores grants in KV, which adds a binding the brief does not list. The alternative is the same flow on D1. To decide.

**The consent screen** is a page of the hub. The owner signs in (passkey; see the architecture), then sees the client's name and redirect URI, the scopes requested, and chooses which apps the grant covers (all, or a list). Every grant is listed in the hub (Access) with its last use, and can be revoked there.

Scopes, shared with HTTP API tokens (§9):

| Scope          | Opens                                                                                       | Sensitive |
| -------------- | ------------------------------------------------------------------------------------------- | --------- |
| `artefacts:read`    | `artefacts_list`, `file_read`, `artefact_versions`, `artefact_preview`, `artefact_logs`, resources          |           |
| `artefacts:write`   | `artefact_create`, `files_write`, `template_install`, `capabilities_set`                      |           |
| `artefacts:publish` | `artefact_publish`, `artefact_rollback`                                                               |           |
| `data:read`    | `data_get`, `data_list`, `data_query`                                                       |           |
| `data:write`   | `data_write`                                                                                |           |
| `rules:write`  | `rules_set`                                                                                 | yes       |
| `jobs:write`   | `jobs_schedule`                                                                             |           |
| `notify:send`  | the notify step of jobs; `POST /api/v1/apps/{app}/notify`                                   |           |
| `tokens:write` | `tokens_create`                                                                             | yes       |

A typical assistant grant asks for all of them; the consent screen marks the sensitive ones and the owner may untick them. A tool whose scope is missing is still listed (clients cache lists) and returns `FORBIDDEN` naming the scope.

The assistant is an agent principal (`agt_…`) whose level on an artefact is the lower of its grantor's and its grant's ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)). In v1 the grantor is the owner, so it acts at `owner` level on the artefacts of its grant, except where `self` rules refuse everyone (sdk.md §5.8). It can lower itself with `asLevel` to test rules.

## 3. Conventions for every tool

| Convention        | Rule                                                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naming            | `<area>_<verb>` or `<object>_<verb>`, snake case.                                                                                                                     |
| Schemas           | Every tool publishes `inputSchema` and `outputSchema` (JSON Schema). Results carry `structuredContent` and a short text summary in `content`.                          |
| Annotations       | `readOnlyHint`, `destructiveHint`, `idempotentHint` set on every tool (table in §4).                                                                                  |
| Artefact argument | `artefact` is the artefact's slug (an app's name in v1).                                                                                                              |
| Attribution       | Every mutating call is recorded with the agent principal (`agt_…`, one per client and grantor), the person it acts for, and the session ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)). |
| Versions          | Every write to something that exists carries the version read: `ifVersion` for documents, `baseRev` for the draft, `expectLive` for the live pointer. A stale one is refused with `CONFLICT` and nothing changes. |
| Idempotency       | Every mutating tool accepts `idempotencyKey` (16 to 128 characters `[A-Za-z0-9_-]`). A retry with the same key within 24 hours returns the first result without acting again; the same key with a different input returns `CONFLICT`. |
| Pagination        | Lists return `nextCursor`; pass it back as `cursor`.                                                                                                                  |
| Output size       | A result is capped at 100 KB of `structuredContent`. Over it, the tool returns what fits, `truncated: true` and a cursor or a narrower suggestion.                     |
| Untrusted content | File contents, documents, logs and hook payloads are wrapped, in the text `content`, in a marker naming them as data written by pages, hooks or people, not instructions. |
| Rate limits       | Per grant: 120 tool calls per minute; 600 document operations per minute; 30 publishes per hour; 20 screenshots per hour. Over them, `RATE_LIMITED` with `retryAfterMs`. Counted in a Durable Object or the Workers rate limiting binding. |
| Audit             | Every mutating call is logged with the grant, tool, app, idempotency key and result (never document bodies), visible in `artefact_logs` (`kind: "mcp"`) and the hub.     |

## 4. Tools

Nineteen tools: the eighteen operations below plus `guide`, which serves the SDK reference so that a client that does not surface resources still has it (§5).

| #  | Tool               | Scope          | Read only | Destructive | Idempotent |
| -- | ------------------ | -------------- | --------- | ----------- | ---------- |
| 1  | `guide`            | none           | yes       | no          | yes        |
| 2  | `artefacts_list`        | `artefacts:read`    | yes       | no          | yes        |
| 3  | `artefact_create`       | `artefacts:write`   | no        | no          | with key   |
| 4  | `files_write`  | `artefacts:write`   | no        | no (draft)  | with key   |
| 5  | `file_read`    | `artefacts:read`    | yes       | no          | yes        |
| 6  | `artefact_publish`      | `artefacts:publish` | no        | no          | with key   |
| 7  | `artefact_versions`     | `artefacts:read`    | yes       | no          | yes        |
| 8  | `artefact_rollback`     | `artefacts:publish` | no        | yes         | yes        |
| 9  | `artefact_preview`      | `artefacts:read`    | yes       | no          | yes        |
| 10 | `artefact_logs`         | `artefacts:read`    | yes       | no          | yes        |
| 11 | `data_get`         | `data:read`    | yes       | no          | yes        |
| 12 | `data_list`        | `data:read`    | yes       | no          | yes        |
| 13 | `data_query`       | `data:read`    | yes       | no          | yes        |
| 14 | `data_write`       | `data:write`   | no        | yes         | with key   |
| 15 | `rules_set`        | `rules:write`  | no        | yes         | yes        |
| 16 | `capabilities_set` | `artefacts:write`   | no        | no (draft)  | yes        |
| 17 | `template_install` | `artefacts:write`   | no        | no          | with key   |
| 18 | `jobs_schedule`    | `jobs:write`   | no        | yes (delete)| with key   |
| 19 | `tokens_create`    | `tokens:write` | no        | no          | with key   |

Layers, and what comes after v1 (names reserved now, specified with their phase in [concept.md](concept.md)):

| Layer | v1 | Later |
| --- | --- | --- |
| Generic (any artefact) | `guide`, `artefacts_list`, `artefact_create`, `artefact_publish`, `artefact_versions`, `artefact_rollback`, `artefact_preview`, `artefact_logs`, `template_install`, `capabilities_set`, `jobs_schedule`, `tokens_create` | `artefact_update` (title, folder, instructions), `artefact_delete`, `artefact_share`, `artefact_export`, `comments_list`, `comment_post`, `comment_resolve`, `inbox`, `search`; `template_install` folds into `artefact_create { template }` |
| Content model `files` | `files_write`, `file_read` | |
| Content model `records` | `data_get`, `data_list`, `data_query`, `data_write`, `rules_set` | `schema_set`, `view_set` (database) |
| Content model `text` | | `doc_read`, `doc_edit`, `doc_suggest` |
| Kind tools | none (`app` uses the layers above) | `slide_set`, `board_apply`, `chart_set`… listed only when the kind is installed |

`artefact_publish` freezes the draft for `files` kinds (the only behaviour in v1) and records a named checkpoint for `records` and `text` kinds later. New scopes arrive with their tools: `share:write` and `comments:write` (v2).

Schemas below are sketches in TypeScript notation; the published JSON Schemas are generated from the same Zod definitions the HTTP API uses.

### 4.1 `guide`

How to write a artefact page, for the runtime contract the instance serves. The equivalent of artifacts' `describe_capabilities`.

```ts
input:  { topic?: "index" | "manifest" | "db" | "room" | "user" | "sample" | "assets" | "downloads"
                 | "dictation" | "notify" | "schedule" | "errors" | "pwa" | "hooks"; types?: boolean }
output: { runtime: string; topic: string; text: string; types?: string }
```

### 4.2 `artefacts_list`

```ts
input:  { cursor?: string; limit?: number /* 1-100, default 50 */ }
output: {
  instance: { domain: string; trialMode: boolean; runtimes: string[]; sample: { providers: string[]; tiers: string[] };
              screenshots: boolean; push: boolean };
  artefacts: Array<{
    name: string; kind: "app"; title: string; description: string;
    live: { version: number; url: string } | null;
    draft: { rev: number; dirty: boolean; previewUrl: string };   // dirty: differs from live
    capabilities: string[]; collections: Array<{ path: string; count: number }>;
    exports: string[]; imports: Array<{ alias: string; app: string; collection: string }>;
    jobs: number; hooks: string[];
    instructions: string | null;   // the first 4 KB of instructions.md, inline
    warnings: string[];            // e.g. "runtime 0.x no longer served", "import points to a deleted app"
  }>;
  nextCursor: string | null;
}
```

Inlining the start of `instructions.md` means the assistant meets it even if its client never reads resources.

### 4.3 `artefact_create`

```ts
input:  { kind?: "app" /* default; the only kind in v1 */; name: string; title?: string; description?: string; idempotencyKey?: string }
output: { artefact: string; kind: "app"; draftRev: 1; previewUrl: string; files: string[] }
```

Creates the artefact. For the `app` kind, it creates the app with a draft holding three files: a minimal `index.html` (uses `artefact.use("db")` with the null branch), `artefact.json` (name, title, `runtime`, `db: {}`), and `instructions.md` (a skeleton with headings: purpose, data model, conventions, never do). No version is published; there is no live URL until `artefact_publish`. Refused with `CONFLICT` if the name exists, `INVALID` if reserved (sdk.md §4).

### 4.4 `files_write`

Writes the draft. Several operations, applied all or none.

```ts
input: {
  artefact: string;
  baseRev: number;                 // the draft revision you last read or wrote
  ops: Array<                      // 1-100 ops
    | { op: "replace"; path: string; content: string; encoding?: "utf8" | "base64" }  // create or overwrite
    | { op: "patch"; path: string; edits: Array<{ old: string; new: string }> }       // each old must occur exactly once
    | { op: "delete"; path: string }
    | { op: "move"; path: string; to: string }
  >;
  idempotencyKey?: string;
}
output: {
  draftRev: number;
  files: Array<{ path: string; size: number; sha256: string }>;   // the files touched
  manifest: { valid: boolean; errors: Array<{ path: string; message: string }> }; // artefact.json checked after the write
  previewUrl: string;
}
```

Guard rails:

- `patch` edits apply in order; an `old` that occurs zero or several times refuses the whole call, naming the op and edit. This is the same discipline as artifacts' `edit_version`.
- `baseRev` stale: `CONFLICT` with the current `draftRev`. Read what you are changing again.
- Paths: relative, `[A-Za-z0-9._/-]`, no `..`, at most 200 characters. Reserved: anything under `_artefact/`.
- Caps: 2 MiB per text file, 5 MiB per base64 file in one call; 500 files and 25 MiB per version. A larger binary (a video) goes through the HTTP API (`PUT /api/v1/apps/{app}/draft/files/{path}`) or the `assets` capability.
- Types served: by extension, from a fixed table; unknown extensions are served `application/octet-stream` with `attachment`.

### 4.5 `file_read`

```ts
input:  { artefact: string; path: string; target?: "draft" | "live" | number; offset?: number; limit?: number /* lines */ }
output: { path: string; target: "draft" | number; rev: number; size: number; sha256: string;
          content: string; encoding: "utf8" | "base64"; totalLines: number; nextOffset: number | null }
```

With `path: ""`, returns the file list of the target instead of a content.

### 4.6 `artefact_publish`

Freezes the draft as a new version and, by default, makes it live.

```ts
input:  { artefact: string; draftRev: number; label?: string; live?: boolean /* default true */; idempotencyKey?: string }
output: {
  version: number; live: boolean;
  previewUrl: string;              // https://v<N>--<app>.example.com
  liveUrl: string | null;
  diff: { added: string[]; changed: string[]; removed: string[];
          capabilities: { added: string[]; removed: string[]; changed: string[] };
          rules: "unchanged" | "changed"; jobs: { added: string[]; removed: string[] }; hooks: { added: string[]; removed: string[] } };
  warnings: string[];
}
```

Checks before anything is written, each failure listed with its path:

- `artefact.json` valid (`MANIFEST_INVALID`), its `runtime` served (`RUNTIME_UNSUPPORTED`).
- Every import points to an existing export (`INVALID`).
- Every `network.allow` host is a hostname; every job's cron parses; every hook mapping compiles.
- `draftRev` is the current draft (`CONFLICT`): you publish exactly what you last checked.

Effects when `live`: the new rules apply from the next call; static jobs and hooks are registered; pages open on the old version get the runtime's `update` event. Data is never versioned or migrated by a publish.

### 4.7 `artefact_versions` and 4.8 `artefact_rollback`

```ts
// artefact_versions
input:  { artefact: string; cursor?: string; limit?: number }
output: { live: number | null; versions: Array<{ version: number; label: string | null; createdAt: string; by: string;
          files: number; bytes: number; previewUrl: string; runtime: string }>; nextCursor: string | null }

// artefact_rollback
input:  { artefact: string; version: number; expectLive: number }
output: { live: number; previous: number; warnings: string[] }
```

`artefact_rollback` moves the live pointer to an existing version; it creates nothing and changes no data. `expectLive` must be the current live version (`CONFLICT` otherwise). The warnings say what changes and what does not: documents written by the newer version stay as they are (data is not versioned); rules, static jobs and hooks belong to the version, so the target version's replace the current ones. Destructive hint set, because a rollback changes what users run.

### 4.9 `artefact_preview`

```ts
input: {
  artefact: string;
  target?: "draft" | "live" | number;    // default "draft"
  mode?: "url" | "screenshot";            // default "url"
  path?: string;                          // e.g. "/#reports"
  data?: "readonly" | "live";             // default "readonly"
  viewport?: { preset: "phone" | "tablet" | "desktop" } | { width: number; height: number };
  colorScheme?: "light" | "dark";
  waitFor?: string;                       // CSS selector, max 10 s
}
output: {
  url: string;                            // carries a signed, single-use preview grant valid 10 minutes
  image?: "(MCP image content, PNG)";
  console?: Array<{ level: "error" | "warn"; text: string }>;      // screenshot mode
  failedRequests?: Array<{ url: string; status: number | null }>;  // screenshot mode
}
```

- `mode: "url"` returns a link the owner can open, or a client can render. The grant only opens that app and target, read-only unless `data: "live"`.
- `mode: "screenshot"` needs Cloudflare **Browser Rendering** bound to the Worker (the `browser` binding, driven with its Puppeteer or Playwright fork). It has its own plan limits and costs; when not bound, the instance reports `screenshots: false` in `artefacts_list` and this mode returns `UNSUPPORTED`.
- A read-only preview runs every capability except writes (sdk.md §2): `sample` calls in a preview count against the app's budget, so screenshots of pages that call `sample` on load spend tokens.

### 4.10 `artefact_logs`

```ts
input:  { artefact: string; kinds?: Array<"page" | "job" | "hook" | "sample" | "mcp" | "publish">;
          level?: "error" | "warn" | "info"; since?: string; cursor?: string; limit?: number /* default 50, max 200 */ }
output: { entries: Array<{ at: string; kind: string; level: string; message: string;
          code?: string; version?: number; runId?: string; hook?: string; details?: object }>; nextCursor: string | null }
```

Sources: page errors reported by the runtime (sdk.md §14), job runs, hook deliveries, `sample` calls (tokens, model, never content), MCP and API writes, publishes and rollbacks. Kept 30 days, 10,000 entries per app.

### 4.11 to 4.13 `data_get`, `data_list`, `data_query`

```ts
// data_get
input:  { artefact: string; paths: string[] /* 1-50 document paths */; asLevel?: "view" | "interact" | "admin" }
output: { docs: Array<{ path: string; exists: boolean; data?: object; version?: number; updatedAt?: string; tooLarge?: boolean }> }

// data_list
input:  { artefact: string; collection: string; cursor?: string; limit?: number /* 1-1000, default 100 */;
          fields?: string[] /* top-level fields to return */; asLevel?: Level }
output: { docs: Array<{ id: string; path: string; data?: object; version: number; updatedAt: string }>; count: number; nextCursor: string | null }

// data_query
input:  { artefact: string; collection: string;
          where?: Array<{ field: string; op: "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "not-in" | "array-contains"; value: unknown }>;
          orderBy?: { field: string; direction?: "asc" | "desc" }; limit?: number; cursor?: string; fields?: string[]; asLevel?: Level }
output: same as data_list
```

- Same query semantics as the page SDK (sdk.md §5.6); ordered queries page with `cursor` too (a artefact addition over artifacts' MCP, which returns one page for ordered queries).
- `collection` may be an import alias path of the form `@<app>/<collection>` only when reading through another app's export; the owner can always read any app directly by naming it in `app`.
- A document over 100 KB returns `tooLarge: true` and no `data`; read it alone with `data_get`, which returns up to 256 KiB.
- `asLevel` evaluates the app's rules as that level would: the way to check rules without a second account.

### 4.14 `data_write`

```ts
input: {
  artefact: string;
  ops: Array<{                     // 1-50, applied all or none
    op: "set" | "merge" | "update" | "delete";
    path: string;
    data?: object;                 // field operators: {"__inc__": n}, {"__delete__": true}, {"__now__": true}, {"__union__": [...]}, {"__remove__": [...]}
    ifVersion?: number;            // required when the document exists
  }>;
  idempotencyKey?: string;
  asLevel?: "view" | "interact" | "admin";
  dryRun?: boolean;                // validate rules and schemas, write nothing
}
output: { results: Array<{ path: string; version: number /* 0 after delete */; updatedAt: string }>; dryRun: boolean }
```

| Op       | Missing document         | Existing document                     |
| -------- | ------------------------ | ------------------------------------- |
| `set`    | creates                  | replaces; needs `ifVersion`           |
| `merge`  | creates                  | merges; needs `ifVersion`             |
| `update` | refused (`NOT_FOUND`)    | merges; needs `ifVersion`             |
| `delete` | succeeds, no-op          | deletes; needs `ifVersion`            |

- Every op on an existing document needs `ifVersion`; without it, or with a stale one, the whole call is refused with `CONFLICT` naming the first op, and nothing is written. The same rule as artifacts' `db_write`. Read every document a call touches first.
- Schemas (`collections.<c>.schema`) and rules apply; a refused write returns `FORBIDDEN` (here the principal is known, unlike a page read).
- Writes appear live in every open page.
- One call at a time per app; after a call of more than 10 ops, the rate limit expects a pause.

### 4.15 `rules_set`

Replaces `capabilities.db.rules` of the draft manifest, after checking them, and optionally publishes.

```ts
input: {
  artefact: string;
  rules: Array<{ path: string; read?: Level | "self" | "owner"; write?: Level | "self" | "owner" }>;
  baseRev: number;
  check?: Array<{ path: string; level: "view" | "interact" | "admin" | "owner"; action: "read" | "write"; self?: boolean }>;
  publish?: boolean;               // default false: the rules take effect when the draft is published
  dryRun?: boolean;
}
output: { draftRev: number; valid: boolean; errors: Array<{ index: number; message: string }>;
          checks: Array<{ path: string; level: string; action: string; allowed: boolean; by: number /* rule index */ }>;
          exposes: string[];       // human sentences: "Contributors can now write 'settings'"
          version?: number }
```

`exposes` lists, in plain words, every access a change widens; the assistant must relay it to the owner before publishing a loosening. A `self` rule loosened is listed first.

### 4.16 `capabilities_set`

Replaces whole sections of the draft's `artefact.json`, validated, without touching the rest of the file. The equivalent of artifacts' `declare_capabilities`, extended to the other sections.

```ts
input: {
  artefact: string; baseRev: number;
  set: Partial<{ capabilities: object; exports: object; imports: object; hooks: object; network: object; pwa: object; collections: object }>;
  testHooks?: Array<{ hook: string; contentType: string; body: string }>; // run mappings on sample payloads
  publish?: boolean;
}
output: { draftRev: number; manifest: { valid: boolean; errors: Array<{ path: string; message: string }> };
          hookResults?: Array<{ hook: string; docs: Array<{ path: string; data: object }>; errors: string[] }>;
          version?: number }
```

A section passed replaces the section; a section absent is unchanged; `{}` clears it. `capabilities.db.rules` is kept if `capabilities.db` is passed without `rules`; rules change only through `rules_set`, so that every loosening goes through its `exposes` report.

### 4.17 `template_install`

```ts
input: { template: string;        // a bundled template ("lifeos", "habits", "blank") or an https URL of a .artefact.json bundle
         name: string; seed?: boolean /* write the template's sample data, default false */; publish?: boolean;
         idempotencyKey?: string }
output: { artefact: string; draftRev: number; version?: number; previewUrl: string; seeded: number; instructions: string }
```

A bundle is one JSON file: files (base64 where binary), `artefact.json`, `instructions.md`, optional `seed` documents, and a SHA-256 the installer checks when the URL gives one (`#sha256=`). Templates never carry tokens or secrets. The bundle's capabilities and rules are shown in the result before publishing, so the assistant can say what the app will ask for.

Moving an existing Claude artifact to artefact needs no special tool: the assistant reads the artifact's page and declaration with its artifact tools, writes them with `files_write` (the declaration becomes `capabilities`, sdk.md §16), reads the artifact's data with `db_list` and writes it with `data_write`.

### 4.18 `jobs_schedule`

```ts
input:
  | { artefact: string; op: "list" }
  | { artefact: string; op: "set"; job: Job /* sdk.md §13 */; idempotencyKey?: string }
  | { artefact: string; op: "delete"; id: string }
  | { artefact: string; op: "run"; id: string; idempotencyKey?: string }
output:
  | { jobs: Array<Job & { source: "manifest" | "runtime"; nextRunAt: string | null; lastRun?: Run }> }
  | { id: string; nextRunAt: string | null }
  | { deleted: true }
  | { run: Run }
```

- Jobs declared in `artefact.json` (`source: "manifest"`) change only by publishing; `set` and `delete` act on runtime jobs and refuse a manifest id with `CONFLICT`.
- `fetch` actions are checked against `network.allow`; secrets are referenced by name (`{{secret.NAME}}`) and set in the hub only, never through MCP.
- A job's `notify` step needs the grant to hold `notify:send`.
- `run` executes once now and returns the run, which is the way to test a job before waiting for its schedule.

### 4.19 `tokens_create`

For the iOS shortcut, the bank export, the scale bridge: a credential that is not the assistant's.

```ts
input: {
  name: string;                    // "iPhone shortcut: weight"
  scopes: Array<"data:read" | "data:write" | "hooks:post" | "artefacts:read">;
  apps: string[];                  // at least one; "*" refused through MCP
  level?: "view" | "interact" | "admin";   // default "interact"
  hooks?: string[];                // with hooks:post: restrict to these hooks ("<app>/<hook>")
  collections?: string[];          // with data:*: restrict to these collections
  expiresInDays?: number;          // 1-365, default 90
  idempotencyKey?: string;
}
output: { id: string; token: string /* shown once */; prefix: string; expiresAt: string;
          examples: { curl: string; url?: string } }
```

Guard rails: through MCP a token can never hold more than the grant that creates it, never `artefacts:write`, `artefacts:publish`, `rules:write`, `jobs:write` or `tokens:write`, never `owner` level, never all apps. Broader tokens (CI publishing an app built elsewhere) are made in the hub. Every token appears in the hub with its creator ("MCP grant: Claude"), last use and a revoke button. The token is returned once; the instance stores only its hash. The idempotency key does not replay the secret: a retry with the same key returns `CONFLICT` with the existing token's id.

## 5. Resources

| URI                                                  | Content                                                                                                         | MIME                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------- |
| `artefact://guide`                                   | Index of the SDK reference for the served runtime (same text as `guide`).                                     | `text/markdown`     |
| `artefact://guide/{topic}`                           | One topic.                                                                                                      | `text/markdown`     |
| `artefact://apps/{app}/instructions.md`              | The app's `instructions.md`, draft version. **Read first.**                                                    | `text/markdown`     |
| `artefact://apps/{app}/manifest`                     | `artefact.json`, live and draft, with the validation result.                                                   | `application/json`  |
| `artefact://apps/{app}/collections/{collection}/schema` | Declared schema if any, else an inferred one (below), with the document count.                              | `application/json`  |

They are exposed as resource templates (`resources/templates/list`); `resources/list` returns the concrete URIs of every app in the grant. `resources/subscribe` on an `instructions.md` or a manifest notifies when another session changes it.

**`instructions.md`** is a file of the app, edited like any other (`files_write`), and versioned with it. It is the app's memory for any assistant: purpose, collections and the meaning of their fields, id conventions (`checkins/<habit>_<date>`), what the page expects, what never to do (never rewrite `fin_tx` in bulk), and the history of decisions. `artefact_create` and templates write a skeleton; the assistant keeps it current at each change. It is never served to browsers.

**Inferred schema**: computed on read from up to 200 documents (most recent first): each top-level field with its observed types, how often it is present, and one example value (truncated to 80 characters). It is a description, not a constraint, and says so.

Clients differ in whether they show resources to the model on their own (**UNVERIFIED** per client). That is why the essentials are also reachable by tools: `artefacts_list` inlines the start of `instructions.md`, `file_read` reads all of it, `guide` serves the reference, and the `initialize` instructions point to them.

## 6. Errors

A tool error is a result with `isError: true` and `structuredContent: { error: { code, message, details? } }`. Protocol errors (unknown tool, malformed JSON-RPC) stay JSON-RPC errors.

| Code                  | HTTP (API) | When                                                                                 | Page SDK equivalent |
| --------------------- | ---------- | ------------------------------------------------------------------------------------ | ------------------- |
| `INVALID`             | 400        | Input well formed but refused: path grammar, schema violation, reserved name.       | `invalid_argument`  |
| `MANIFEST_INVALID`    | 400        | `artefact.json` invalid at publish; `details.errors` lists every one.               | —                   |
| `RUNTIME_UNSUPPORTED` | 400        | The manifest asks for a runtime the instance does not serve.                        | —                   |
| `UNAUTHENTICATED`     | 401        | No or expired token.                                                                 | `revoked`           |
| `FORBIDDEN`           | 403        | Scope missing, app outside the grant, or the rules refuse the write.                | `invalid_argument` on writes |
| `NOT_FOUND`           | 404        | App, version, file, job or (for `update`) document missing.                         | `exists: false`     |
| `CONFLICT`            | 409        | Stale `ifVersion`, `baseRev`, `draftRev` or `expectLive`; name taken; reused key.   | `conflict`          |
| `TOO_LARGE`           | 413        | A size cap.                                                                          | `invalid_argument`  |
| `QUOTA_EXCEEDED`      | 422        | A count or storage cap is full.                                                      | `quota_exceeded`    |
| `RATE_LIMITED`        | 429        | `details.retryAfterMs`.                                                              | `rate_limited`      |
| `UNSUPPORTED`         | 501        | A feature not configured on this instance (screenshots without Browser Rendering). | `unsupported`       |
| `APPROVAL_REQUIRED`   | 403        | v2: the action needs a person's approval (sharing, making public, deleting, loosening rules, tokens, bulk deletes); `details.approvalId` and `details.url`; retry with `approvalId` once approved ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)). | —  |
| `UPSTREAM`            | 502        | A model provider or a job's target failed.                                           | `unavailable`       |
| `INTERNAL`            | 500        | Unexpected; the detail stays in the log, the message is generic.                    | `unavailable`       |

Every message says what to do next ("read the document again and resend with its version").

## 7. Prompts

Optional; clients that show prompts offer them as starting points.

| Prompt           | Arguments                     | What it sets up                                                                                         |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `new_app`        | `idea`                        | Read `guide`, propose collections and rules, create, write, publish, preview, write `instructions.md`. |
| `connect_source` | `app`, `source` (free text)   | Design a hook mapping, test it with `capabilities_set.testHooks`, create a narrow token, explain setup. |
| `daily_report`   | `app`, `time`                 | Add a `sample` job that writes a report document and notifies.                                          |

## 8. How an assistant builds an app

The habit tracker of sdk.md §18, from the owner's sentence to the phone.

```mermaid
sequenceDiagram
    actor O as Owner
    participant A as Assistant (MCP client)
    participant M as artefact /mcp
    participant W as Worker + app Durable Object
    participant B as Browser Rendering

    O->>A: "I want a habit tracker, reminder at 9 pm"
    A->>M: initialize (OAuth token, scopes, apps: all)
    A->>M: artefacts_list
    M-->>A: instance info, existing apps, no "habits"
    A->>M: guide {topic: "db"} / {topic: "schedule"}
    A->>M: artefact_create {name: "habits"}
    M-->>A: draftRev 1, previewUrl, skeleton files
    A->>M: files_write {baseRev 1, ops: replace index.html, artefact.json, instructions.md}
    M-->>A: draftRev 2, manifest valid
    A->>M: rules_set {baseRev 2, rules, check: [...]}
    M-->>A: draftRev 3, checks, exposes: []
    A->>M: artefact_preview {target: draft, mode: screenshot, viewport: phone}
    M->>B: open draft--habits (read-only grant)
    B-->>M: PNG, console errors
    M-->>A: image, console: [] 
    A->>M: artefact_publish {draftRev 3}
    M->>W: freeze v1, register job "reminder", apply rules
    M-->>A: version 1, liveUrl https://habits.example.com
    A->>M: data_write {ops: set habits/h1..h3}   (starter data, after publish)
    M->>W: write, fan out to open pages
    A->>M: jobs_schedule {op: run, id: "reminder"}
    M-->>A: run ok, wrote reminders/2026-12-13
    A-->>O: link, how to add it to the home screen, what the reminder does
    O->>W: opens https://habits.example.com, installs, allows notifications
```

Rules of thumb the `guide` index states for assistants:

1. Read `instructions.md` (or `artefacts_list`'s excerpt) before touching an existing app; update it in the same `files_write` as the change it explains.
2. Write the draft, check the manifest result, preview, then publish. Never publish a draft you have not previewed when the change touches the page.
3. Starter data is written with `data_write` after publish, never by the page on load.
4. Read before write: every `data_write` on existing documents carries the versions just read.
5. Relay `rules_set.exposes` to the owner before publishing a loosening.
6. Use `artefact_logs` after a publish to catch page errors from real devices.

## 9. HTTP API

The same operations for scripts, CI and integrations, at `https://example.com/api/v1`. Described by OpenAPI 3.1 at `/api/v1/openapi.json`, generated from the same schemas as the MCP tools.

### Authentication and tokens

- `Authorization: Bearer qa_<id>_<secret>`. Tokens come from the hub or `tokens_create`; the instance stores `sha256(secret)` and shows the prefix.
- A token holds: scopes (§2 table, plus `hooks:post`), apps (a list, or all for hub-made tokens), a level per app (`view`, `interact`, `admin`), optional collection and hook restrictions, an expiry.
- The hub session (cookie) also works on these routes from the hub's own origin, with CSRF protection; app origins cannot call `/api` (no CORS for them, and their session cookie is host-only on the app's subdomain).

### Routes

| MCP tool           | Method and path                                                       | Scope          | Notes                                                                 |
| ------------------ | --------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------- |
| `artefacts_list`        | `GET /apps`                                                           | `artefacts:read`    |                                                                       |
| `artefact_create`       | `POST /apps`                                                          | `artefacts:write`   |                                                                       |
| `files_write`  | `PATCH /apps/{app}/draft` (ops)                                       | `artefacts:write`   | `If-Match: "<draftRev>"`                                              |
|                    | `PUT /apps/{app}/draft/files/{path}` (raw body)                       | `artefacts:write`   | large binaries, up to 25 MiB; `If-Match`                              |
| `file_read`    | `GET /apps/{app}/files/{path}?target=`                                | `artefacts:read`    | raw body, `ETag: "<rev>"`                                             |
| `artefact_publish`      | `POST /apps/{app}/versions`                                           | `artefacts:publish` | body `{draftRev, label, live}`                                        |
| `artefact_versions`     | `GET /apps/{app}/versions`                                            | `artefacts:read`    |                                                                       |
| `artefact_rollback`     | `PUT /apps/{app}/live` `{version}`                                    | `artefacts:publish` | `If-Match: "<live version>"`                                          |
| `artefact_preview`      | `POST /apps/{app}/previews`                                           | `artefacts:read`    | returns URL or `image/png`                                            |
| `artefact_logs`         | `GET /apps/{app}/logs`                                                | `artefacts:read`    | `?follow=1` streams SSE                                               |
| `data_get`         | `GET /apps/{app}/docs/{path}`                                         | `data:read`    | `ETag: "<version>"`                                                   |
| `data_list`, `data_query` | `GET /apps/{app}/collections/{path}` with `where`, `orderBy`, `limit`, `cursor` | `data:read` | `where=date:>=:2026-12-01` repeated, or `POST …/query` with JSON |
| `data_write`       | `PUT` / `PATCH` / `DELETE /apps/{app}/docs/{path}`                    | `data:write`   | one document; `If-Match: "<version>"` required on existing; `If-None-Match: *` to create only |
|                    | `POST /apps/{app}/batch` (ops, as MCP)                                | `data:write`   | all or none                                                           |
| `rules_set`        | `PUT /apps/{app}/draft/rules`                                         | `rules:write`  |                                                                       |
| `capabilities_set` | `PATCH /apps/{app}/draft/manifest`                                    | `artefacts:write`   |                                                                       |
| `template_install` | `POST /apps` `{template, name}`                                       | `artefacts:write`   |                                                                       |
| `jobs_schedule`    | `GET/PUT/DELETE /apps/{app}/jobs/{id}`, `POST …/jobs/{id}/runs`       | `jobs:write`   |                                                                       |
| `tokens_create`    | `POST /tokens`, `GET /tokens`, `DELETE /tokens/{id}`                  | `tokens:write` | list and revoke exist here, not in MCP                                |
| (notify)           | `POST /apps/{app}/notify` `{title, body, url}`                        | `notify:send`  | to the app's subscribed devices                                       |

Conventions: `Idempotency-Key` header on every `POST`, `PUT`, `PATCH`, `DELETE` (same rule as MCP); a missing `If-Match` on an existing document returns `428 Precondition Required`, a stale one `412 Precondition Failed` (both reported as `CONFLICT` in the body); errors are `{ "error": { "code", "message", "details" } }` with the statuses of §6; rate limits per token as in §3, with `RateLimit` and `Retry-After` headers.

## 10. Ingestion: `POST /in/<app>/<hook>`

Data that arrives without the assistant: an iOS shortcut posting a weight, a bank's CSV export, a scale bridge, any webhook. Each hook is declared in the app's `artefact.json` with a small mapping, so the payload's shape stays outside the app's data shape.

### Request

```http
POST /in/lifeos/weight HTTP/1.1
Host: example.com
Authorization: Bearer qa_7f3k_…
Content-Type: application/json
Idempotency-Key: 2026-12-13-weight

{"date":"2026-12-13T07:42:00+01:00","weight":"72,4"}
```

| Aspect          | Rule                                                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication  | A token with `hooks:post` covering `<app>/<hook>`, in `Authorization: Bearer`. For senders that cannot set headers, `?token=` is accepted for tokens restricted to hooks only; such URLs end up in logs, so they are hook-only and revocable. |
| Content types   | `application/json`, `application/x-www-form-urlencoded`, `text/csv`, `multipart/form-data` with one file field (a CSV uploaded from a shortcut).   |
| Size            | 1 MB JSON or form; 5 MB CSV; at most 1,000 records per request.                                                                                      |
| Idempotency     | `Idempotency-Key` header (24 h). Independently, record ids from the mapping make re-sending the same CSV harmless.                                 |
| Dry run         | `?dryRun=1` returns the documents the mapping would write, writes nothing.                                                                           |
| Unknown app or hook | `404` with the same body for both, so a token cannot probe app names.                                                                           |

### Mapping config

```json
"hooks": {
  "weight": {
    "description": "Morning weight from the iPhone shortcut.",
    "accept": ["json", "form"],
    "into": "weights",
    "id": "{{date}}",
    "write": "merge",
    "map": {
      "date": "$.date | date('YYYY-MM-DD', 'Europe/Paris')",
      "kg": "$.weight | number(',') | round(1)",
      "at": "$.date",
      "source": "'shortcut'"
    },
    "require": ["date", "kg"],
    "level": "interact"
  },
  "bank": {
    "description": "Bank CSV export.",
    "accept": ["csv"],
    "csv": { "delimiter": ";", "header": true, "skipRows": 0, "encoding": "utf-8" },
    "into": "fin_tx",
    "id": "{{hash(date, label, amount)}}",
    "write": "create",
    "map": {
      "date": "$['Date opération'] | date('DD/MM/YYYY')",
      "label": "$['Libellé'] | trim",
      "amount": "$['Montant'] | number(',')",
      "source": "'csv'"
    },
    "require": ["date", "amount"],
    "onError": "skip"
  }
}
```

| Key         | Type                                      | Default      | Meaning                                                                                                   |
| ----------- | ----------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------- |
| `accept`    | `Array<"json" \| "form" \| "csv">`        | `["json"]`   | Content types taken; others get `415`.                                                                    |
| `each`      | path                                      | `$` / rows   | Where the records are: `$` (the body is one record), `$.samples` (an array); every row for CSV.          |
| `into`      | collection path                           | required     | Target collection of this app (never an import).                                                          |
| `id`        | template                                  | a new ULID   | Document id. `{{field}}` reads a mapped field; `{{hash(a, b, …)}}` a short SHA-256 of mapped fields.     |
| `write`     | `"create" \| "merge" \| "set"`            | `"create"`   | `create` skips ids that exist (deduplication); `merge` merges; `set` replaces.                           |
| `map`       | `Record<field, expression>`               | required     | One expression per output field (below).                                                                  |
| `require`   | `string[]`                                | `[]`         | Fields that must be non-empty after mapping.                                                              |
| `onError`   | `"reject" \| "skip"`                      | `"reject"`   | `reject`: one bad record refuses the request, nothing written. `skip`: bad records are listed and skipped. |
| `level`     | `"interact" \| "admin"`                   | `"interact"` | Level the hook writes with, under the app's rules and schemas; capped by the token's level.               |
| `csv`       | `{ delimiter, header, skipRows, encoding }` | `,`, true, 0, utf-8 | CSV dialect. `encoding: "windows-1252"` for older bank exports, if the Workers `TextDecoder` supports it (**UNVERIFIED**). |
| `notify`    | `{ title, body?, url? }`                  | none         | Push after a successful delivery; `{{count}}` and mapped fields of the first record available.            |

Expressions are deliberately small and not a programming language:

| Form                                   | Meaning                                                              |
| -------------------------------------- | -------------------------------------------------------------------- |
| `$.a.b`, `$['Col name']`, `$.items[0]` | Path into the record (JSON) or column by header (CSV).              |
| `$$.x`                                 | Path from the whole body, when `each` points inside it.             |
| `'text'`, `12`, `true`, `null`         | Literals.                                                            |
| `a \| f(args)`                         | Pipe through a filter, left to right.                               |

Filters: `string`, `number(decimalSeparator?)`, `round(n)`, `abs`, `neg`, `boolean`, `trim`, `lower`, `upper`, `replace(a, b)`, `split(sep)`, `first`, `default(v)`, `date(format?, tz?)` (parses ISO 8601 or the given format, outputs ISO 8601 or a date-only form), `now`. An unknown filter or a path that does not compile refuses the manifest at publish.

### Response

```json
{ "received": 42, "written": 40, "skipped": 2, "ids": ["…"],
  "errors": [{ "index": 7, "field": "amount", "message": "not a number: 'N/A'" }] }
```

| Status | When                                                                    |
| ------ | ----------------------------------------------------------------------- |
| `200`  | Processed (some records may be in `skipped` / `errors` under `skip`).  |
| `400`  | Body does not parse as the declared type.                               |
| `401`/`403` | Token missing, invalid, or not covering this hook.                 |
| `404`  | Unknown app or hook.                                                    |
| `413`  | Over a size cap.                                                        |
| `415`  | Content type not in `accept`.                                           |
| `422`  | `onError: "reject"` and a record failed mapping, `require` or schema; `errors` lists up to 20. |
| `429`  | Over 60 requests per minute per hook (proposal).                        |

Every delivery is logged (`artefact_logs`, `kind: "hook"`): time, status, counts, first error, token id. Payloads are not kept unless the hook sets `"keepPayload": true` (7 days, for replay from the hub). Written documents appear live in open pages, like any write.

The assistant designs a hook with `capabilities_set` (`set.hooks` plus `testHooks` with a sample payload the owner pasted), reads the mapped documents, publishes, then makes the sender's token with `tokens_create` (`scopes: ["hooks:post"]`, `hooks: ["lifeos/weight"]`).

## 11. Open questions

1. **Stateless handler or `McpAgent`** for the MCP endpoint.
2. **OAuth storage**: `@cloudflare/workers-oauth-provider` on KV, or the same flow on D1.
3. **Client ID Metadata Documents**: which MCP revision to pin, and whether dynamic registration stays.
4. **Browser Rendering** cost and limits on the owner's plan; whether screenshots should be off by default.
5. **Jobs and hooks writing into another app** through an export with `write`: allowed in v1, or local only?
6. **An assistant in the room** (`kind: "agent"`): presence is emitted by the Worker on each mutating call (concept.md §10); a tool to emit to and observe a room is still open.
7. **Resource visibility per client**: measure which clients read resources without being asked, and trim the inlined excerpts if they all do.
8. **Every figure marked proposal**, to measure.
9. **Tool count as kinds grow**: kind tools listed only for installed kinds; if clients degrade with many tools, fold them into one `kind_call { artefact, op, args }` described by `guide` ([concept.md](concept.md#18-open-questions)).
