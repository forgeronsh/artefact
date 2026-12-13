# artefact architecture

> Status: proposal (December 13, 2026), to be validated. It derives from [`brief.md`](brief.md), which stays authoritative. Decisions and their rationale are in [`decisions/`](decisions/); this document gives the outcome. The data model is in [`data-model.md`](data-model.md), live updates in [`realtime.md`](realtime.md).

This document describes **the repository that builds artefact** and **the one Worker it deploys**. It does not describe how to write an app for artefact; that is the in-page contract, summarised in "Capabilities" below and specified by `packages/contract`.

Where this document relies on a Cloudflare behaviour it has not checked against the current documentation, it says **UNVERIFIED**. Each such point is a task for the first spike, not a fact.

## Artefacts and kinds

artefact hosts **artefacts**, typed by a **kind** ([`concept.md`](concept.md), [DEC-0006](decisions/DEC-0006-artefacts-are-typed.md)). v1 has one kind, `app`, and this document describes it; the names are generic where later kinds must fit without a migration:

| Generic in v1 | Meaning |
| --- | --- |
| D1 `artefacts` with `kind`, `kind_version`, `space_id`, `folder_id` | The registry stores artefacts; an app is a row with `kind = "app"`. v1 has the admin's personal space with its folder tree; organisation and shared spaces come with people ([DEC-0014](decisions/DEC-0014-spaces-and-tree.md)) |
| `ArtefactStore` | The one Durable Object class, one per artefact: its file map, records or data (an app's `db` in v1) and its change history |
| `<slug>.<base>` | Every artefact has its own origin, whatever its kind; in this document `<app>` is an app's slug |
| `history` in the `ArtefactStore` | One live state and an append-only history of changes for every content model; no versions, drafts or publish ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)) |
| MCP `artefact_*`, `files_*`, `data_*` | Generic and content-model tools; kind tools come with kinds ([`mcp.md`](mcp.md#4-tools)) |
| `actor`, `on_behalf_of`, `session` on every change | Agents are principals; every change is attributed ([DEC-0008](decisions/DEC-0008-agents-are-principals.md)) |
| Kind interface | Model, schema, views, agent tools, exports; `app` implements it ([DEC-0009](decisions/DEC-0009-kinds-are-plugins.md)). Later kinds are `packages/kind-<id>` with a viewer bundle served at `/_artefact/kinds/<id>/<version>/` on the artefact's origin |

Sharing with people ([DEC-0010](decisions/DEC-0010-people-and-sharing.md)), comments, embeds between artefacts ([DEC-0011](decisions/DEC-0011-embeds-and-data-links.md)) and the other kinds are after v1; [`concept.md`](concept.md#17-roadmap) gives the order.

## Overview

```mermaid
flowchart LR
  subgraph Clients
    OWNER["Owner's browser<br/>hub · apps · PWA"]
    AI["MCP client<br/>(Claude first)"]
    EXT["iOS shortcut · scale · bank CSV<br/>(API token)"]
  end

  subgraph CF["Owner's Cloudflare account"]
    W["Worker `artefact` (Hono)<br/>routing by host: hub · app · API · MCP · OAuth · ingest"]
    subgraph DO["Durable Objects"]
      AS["ArtefactStore, one per app<br/>SQLite: file map, documents, history,<br/>subscriptions, jobs, logs<br/>WebSockets (hibernation)"]
    end
    D1[("D1 `artefact-registry`<br/>artefacts, members, spaces, folders,<br/>grants, tokens, sessions, audit")]
    R2[("R2 `artefact-files`<br/>app files by content hash,<br/>assets, raw ingests, exports")]
    KV[("KV `OAUTH_KV`<br/>OAuth grants (library storage)")]
    AIB["Anthropic API (owner key)<br/>or Workers AI binding"]
  end

  OWNER -- "HTTPS, WebSocket" --> W
  AI -- "MCP over HTTP, OAuth 2.1" --> W
  EXT -- "HTTPS + token" --> W
  W -- "RPC, WebSocket upgrade" --> AS
  W --- D1
  W --- R2
  W --- KV
  AS --- R2
  W -- "sample" --> AIB
  AS -- "jobs (alarms)" --> AIB
```

One deployable, one Durable Object class, three storage bindings. Everything an app, a person or an agent does goes through the routes and messages defined in `packages/contract`.

| Piece | Cloudflare product | Why it is there |
| --- | --- | --- |
| Worker `artefact` | Workers (Paid plan assumed, $5 per month) | The only entry point: routing, auth, serving files, API, MCP, OAuth |
| `ArtefactStore` | Durable Objects with SQLite storage | One strongly consistent store per app, the WebSocket hub for its viewers, its job timer (DEC-0001, DEC-0004) |
| `artefact-registry` | D1 | What spans apps: the registry, tokens, sessions, audit. Read by the hub in lists and filters and by the CLI (DEC-0001) |
| `artefact-files` | R2 | Immutable file contents by hash (the live files and every past file the history refers to), uploaded assets, raw ingestion payloads, data exports |
| `OAUTH_KV` | Workers KV | Required by `@cloudflare/workers-oauth-provider` for its grants and tokens; nothing else uses it |
| Static assets | Workers Static Assets | The built hub (Vite) and the built in-page SDK, served by the same Worker |
| Cron Triggers | Workers | Instance housekeeping only (garbage collection, expiry, repair of file map copies); app jobs use alarms |
| `AI` (optional) | Workers AI | Fallback model for `sample` when the owner has no Anthropic key |
| `BROWSER` (optional) | Browser Rendering | Screenshots for the MCP `preview` tool; the tool works without it (URL and logs only) |

## The deployable

### Hosts

artefact needs a **base domain** on a zone of the owner's Cloudflare account, for example `q.example.com` or a dedicated `example-apps.net`. Each app gets its own origin under it (DEC-0002).

| Host | What answers |
| --- | --- |
| `<base>` | The hub, the HTTP API, the MCP endpoint, OAuth, passkey sign-in, ingestion |
| `<app>.<base>` | The app, in its live state: one origin per artefact |

There are no version or draft hosts: an artefact has one live state and a history of changes ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)). An app name is `[a-z0-9-]{2,32}`, never contains `--` (kept reserved), and is not one of the reserved names (`hub`, `www`, `api`, `mcp`, `in`, `auth`, `draft`), as `sdk.md` §4 says. App hosts are **one label** under the base, so one wildcard certificate covers them.

When opened through the MCP `preview` tool the app runs read-only by default (writes reject `read_only`, see `sdk.md` §2), so an agent's screenshot cannot damage the owner's data.

**Certificates** (checked, [research note](research/holding-artefacts.md) §4.4): Cloudflare's Universal SSL covers the apex and one level of subdomain of a zone. With `<base>` = the zone apex (`example-apps.net`), `*.example-apps.net` is covered for free. With `<base>` = a subdomain of a zone (`q.example.com`), the apps are two levels deep (`lifeos.q.example.com`) and need a certificate for `*.q.example.com` (Advanced Certificate Manager or Total TLS, a paid option). The CLI recommends a dedicated domain and refuses neither.

**No custom domain**: on `artefact.<account>.workers.dev` there are no wildcard subdomains. artefact then runs in **path mode** (`/a/<app>/`, called trial mode in `sdk.md`), with each app served as an opaque origin through a CSP sandbox, and the features that need a real origin are off: offline cache, per-app install, per-app cookies. Path mode is for a first trial; DEC-0002 explains the trade.

### Routes of the Worker

The Worker routes on the `Host` header first, then on the path. The Hono app is built once, with one sub-app per host kind.

| Host | Path | Method | What it does | Auth |
| --- | --- | --- | --- | --- |
| base | `/`, `/*` (no match below) | GET | Hub SPA from static assets (`index.html` fallback) | none for the shell; the SPA calls the API |
| base | `/api/v1/*` | all | HTTP API (contract routes): apps, files, history, spaces, folders, data, rules, jobs, hooks, tokens, settings | owner session (hub) or API token |
| base | `/api/v1/hooks/:app/:hook` | POST | Ingestion: JSON, form or CSV into a collection | token scoped to that hook |
| base | `/mcp` | POST, GET | MCP, Streamable HTTP transport | OAuth 2.1 bearer |
| base | `/oauth/authorize`, `/oauth/token`, `/oauth/register`, `/oauth/revoke` | GET, POST | OAuth 2.1 authorization server (`workers-oauth-provider`), dynamic client registration ([`mcp.md`](mcp.md) §2) | owner session on `/oauth/authorize` |
| base | `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` | GET | OAuth metadata (served by the library) | none |
| base | `/auth/*` | GET, POST | Passkey registration and sign-in, setup, sign-out, app hand-off | setup code, passkey |
| base | `/health` | GET | Liveness and version | none |
| app | `/_artefact/runtime/<version>.js` | GET | The in-page runtime (built `packages/sdk`) | none (static code) |
| app | `/_artefact/ws` | GET (Upgrade) | WebSocket to the app's `ArtefactStore`: snapshots, writes, room | app session cookie |
| app | `/_artefact/snap` | GET | Polling fallback when no socket can be opened: snapshots since a cursor | app session cookie |
| app | `/_artefact/sample` | POST | `sample`, streamed (server-sent events) | app session + `sample` grant |
| app | `/_blob/<id>`, `/_artefact/blobs` | GET, POST | The `assets` capability: read and upload (R2), the artifact URL shape for reads | app session + grant |
| app | `/_artefact/callback` | GET | End of the sign-in hand-off from the hub; sets the app session cookie | one-time code |
| app | `/_artefact/manifest.webmanifest`, `/_artefact/sw.js`, `/_artefact/icon-*.png` | GET | Per-app PWA, generated from `artefact.json` | none |
| app | `/*` | GET | The app's live files; `index.html` gets the SDK injected | app session for `index.html`, none for other files (see below) |

Requests to `/_artefact/ws` are upgraded by the Worker after auth, then forwarded to the `ArtefactStore` stub with `fetch`: the Durable Object accepts the socket with the Hibernation API. Every other call to an `ArtefactStore` (API, MCP, jobs, hub) is a **Durable Object RPC** method call (`stub.query(...)`, `stub.write(...)`), typed by the contract. Only an exception's message crosses RPC, so store methods never throw for expected failures: they return `{ error: { code, message } }` as a value, which the Worker maps to the contract's error codes (spike S1).

### Durable Object classes

| Class | Instance key | Holds | Notes |
| --- | --- | --- | --- |
| `ArtefactStore` | `idFromName(artefactId)` (the app's stable id, not its slug, so a rename or a move keeps the data) | File map, documents, history, subscriptions of open sockets, presence, leases, jobs and their runs, app log, idempotency keys | SQLite storage backend (`new_sqlite_classes` in the migration). One alarm, set to the next due job or housekeeping |

There is deliberately one class. The room (presence and ephemeral messages) lives in the same object as the data, so a page needs one socket. If room traffic ever crowds the data path, a `Room` class keyed by `(artefactId, roomName)` splits off without changing the wire protocol.

Placement: a Durable Object runs near where it was first created (UNVERIFIED for SQLite objects created by RPC from a Worker; location hints exist). For one owner this is near the owner, which is what we want.

### Static assets and builds

The Worker deploys with two built outputs as static assets, made by moon tasks before `wrangler deploy`:

- `apps/hub` built by Vite into `apps/hub/dist`, served on the base host.
- `packages/sdk` bundled for browsers (one IIFE file per runtime version, a few kB) by `Bun.build`, served at `/_artefact/runtime/<version>.js` on app hosts. `packages/*` stay uncompiled sources per `AGENTS.md`; the bundle is an output of the Worker's build, not of the package.
- `templates/*` copied as static assets under a non-routed prefix, read by the Worker through the `ASSETS` binding when an app is created from a template.

`assets.run_worker_first` is set so that the Worker decides every request (hub fallback, app hosts, API) and calls `env.ASSETS.fetch` itself for the hub and SDK files.

## Repository layout

```text
artefact/
├── apps/
│   ├── worker/          # @artefact/worker: the one deployable (Hono, ArtefactStore, wrangler.jsonc)
│   └── hub/             # @artefact/hub: the hub UI, React + Vite SPA, built into static assets
├── packages/
│   ├── contract/        # @artefact/contract: path grammar, rules, query matching, wire protocol, artefact.json schema, kind interface, error codes
│   ├── core/            # @artefact/core: neutral engine logic that is not the contract: diffs, cron
│   ├── sdk/             # @artefact/sdk: the in-page runtime (window.artefact.use, alias window.claude.use)
│   ├── mcp/             # @artefact/mcp: MCP tool and resource definitions over the contract
│   ├── cli/             # @artefact/cli: `bunx artefact deploy` and friends (published as the `artefact` binary)
│   └── tsconfig/        # @artefact/tsconfig: compiler options
├── templates/
│   └── lifeos/          # index.html, artefact.json, instructions.md (the app's memory for assistants), seed.json (optional)
├── docs/                # brief, architecture, data model, realtime, decisions
└── scripts/ · .moon/ · .github/   # tooling from forgeronsh/template
```

| Path | Role | Runs on | Depends on |
| --- | --- | --- | --- |
| `apps/worker` | Routing, auth, file serving, API, MCP endpoint, OAuth, `ArtefactStore`, cron handler | workerd | `contract`, `core`, `mcp`, `hono`, `@cloudflare/workers-oauth-provider` |
| `apps/hub` | The owner's interface: spaces and folders, artefacts, history, previews, data browser, grants, tokens, jobs, hooks, settings | browser | `contract` (typed client), `@forgeron/ui`, `react` |
| `packages/contract` | The one contract: path grammar, access rules, query matching and order, field operators, WebSocket messages, `artefact.json` schema, error codes, the kind interface; HTTP routes as data (`defineRoute`, as in StackForge's `platform-contract`) and capability TypeScript types follow with their steps | neutral | `zod` only |
| `packages/core` | Logic both the Durable Object and the page need: path grammar, rule evaluation, query matching and ordering, snapshot diffing, cron expression parsing | neutral, no `node:*`, no DOM | `contract` (types) |
| `packages/sdk` | The in-page runtime: `use(name)`, the `db`, `room`, `sample`, `user`, `assets`, `downloads` namespaces, socket and offline cache | browser | `contract` (types), `core` |
| `packages/mcp` | MCP tools (names, descriptions, input schemas, handlers written against a narrow port) and resources | neutral | `contract` |
| `packages/cli` | `deploy`, `dev`, `domain`, `owner reset`, `token`, `export`; wraps wrangler | Node or Bun | `contract` (client) |
| `templates/lifeos` | The first template and the reference app; an integration test of the SDK's artifact compatibility | browser | nothing (plain HTML, loads `/_artefact/runtime/<version>.js`) |

The hub uses `@forgeron/ui` (React, shadcn shape, tokens, `atoms.css`). Until `@forgeron/ui` is published on npm, the hub takes its components through the shadcn registry of `ui.forgeron.sh` (StackForge D-156) and records the registry version; this is a packaging detail, not an architecture choice.

### Dependency rules

Checked by `.dependency-cruiser.cjs`, rules to add as the packages appear:

- the existing rules hold: no cycles, packages never import apps, apps never import each other, the Worker imports no Node module;
- `contract` imports no other package of the repository, and only `zod` from npm (`contract-is-a-leaf`);
- `core` imports only `contract`, and neither the DOM nor `node:*` (`core-stays-neutral`);
- `sdk` imports only `contract` and `core`; it never imports `zod` at runtime (types only), to stay small in the page (`sdk-stays-light`);
- `mcp` imports only `contract`; it never imports the Worker: the Worker passes it a port (`mcp-takes-a-port`);
- `cli` imports `contract`, never `apps/worker` (it calls the deployed instance over HTTP and wrangler for provisioning);
- `apps/hub` imports `contract` and UI libraries, never `core` internals beyond what it needs for display, never `sdk`;
- `templates/*` import nothing from the repository: an app only knows the in-page contract served at `/_artefact/runtime/<version>.js`.

## How an app is served

### Request flow

```mermaid
sequenceDiagram
  participant B as Browser (lifeos.<base>)
  participant W as Worker
  participant D as D1 registry
  participant R as R2
  participant H as Hub (<base>)
  B->>W: GET / (no app session)
  W->>B: 302 to <base>/auth/app?app=lifeos&return=/
  B->>H: GET /auth/app (owner session cookie, passkey if none)
  H->>B: 302 to lifeos.<base>/_artefact/callback?code=… (one-time, 60 s)
  B->>W: GET /_artefact/callback?code=…
  W->>D: redeem code, create app session
  W->>B: Set-Cookie __Host-q_app (host-only), 302 to /
  B->>W: GET / (app session)
  W->>D: app by slug → head, live file map, grants (cached in isolate)
  W->>R: GET files/<sha256 of index.html>
  W->>B: index.html with SDK script injected, CSP headers
  B->>W: GET /_artefact/runtime/<version>.js, other files (immutable, cached)
  B->>W: GET /_artefact/ws (Upgrade)
  W->>B: 101, socket held by ArtefactStore
```

- **Files** are read from R2 by content hash (`files/<sha256>`). The live file map is held by the `ArtefactStore`, copied to D1 `artefacts.files` after each change, and cached in the isolate's memory keyed by `(artefactId, head)`. Responses for files other than `index.html` carry a short `max-age` with an `ETag` (the hash); the file contents themselves never change under a hash.
- **Non-HTML files are served without a session**: they are code and static assets, like StackForge's views (D-016). Data never travels in a file. An app that must keep a file private puts it in `assets`, which checks the session.
- **SDK injection**: the Worker inserts `<script src="/_artefact/runtime/<version>.js"></script>` as the first child of `<head>` with `HTMLRewriter`, a classic synchronous script, so that `window.artefact` and `window.claude` exist before any script of the app runs. LifeOS tests `window.claude && window.claude.use` synchronously at load; this keeps it working unchanged.

### Origin isolation (DEC-0002)

Each app runs on its own origin (`<app>.<base>`) as a top-level page, and inside the hub only as an iframe of that origin. Reasons:

1. **The data boundary is the origin.** App A cannot read app B's cookie, IndexedDB, service worker or session, and cannot call B's socket with A's credentials. The browser enforces it; artefact does not have to.
2. **Real origins are what PWAs and offline need.** A service worker, IndexedDB and "add to home screen" per app require a non-opaque origin. An opaque, sandboxed origin (Claude artifacts' and StackForge views' approach) throws on IndexedDB and cannot register a service worker.
3. **Artifacts do the same in spirit**: an artifact runs on a separate user-content domain inside a sandboxed frame. artefact keeps the separation and drops the opaqueness, because its apps are the owner's own and need installation and offline.

What the shared registrable domain implies, and how it is handled:

- App hosts and the hub are **same-site**. `SameSite` cookies do not separate them. So the hub's session cookie is host-only (`__Host-q_session`, no `Domain` attribute), every state-changing hub route checks `Origin` equals the base origin and requires `Content-Type: application/json`, and the API sends no CORS headers to app origins.
- App sessions are host-only cookies too (`__Host-q_app`), one per app host.
- A dedicated base domain (not a subdomain of the owner's main site) keeps apps away from cookies the owner's other sites set with `Domain=example.com`. The CLI says so.

Response headers on an app's `index.html`:

| Header | Value (default) | Why |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://esm.sh; style-src 'self' 'unsafe-inline' <same CDNs> https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: <granted image hosts>; media-src 'self' blob: data:; connect-src 'self'; frame-ancestors <base>; base-uri 'none'; form-action 'self'` | Buildless apps load libraries from CDNs, like artifacts. `connect-src 'self'` and an `img-src` without `https:` stop an app (or injected content in it) from sending data anywhere but its own origin; remote images need hosts granted in `artefact.json`. CSP is defence in depth; the real boundary is what the page can read ([research note](research/holding-artefacts.md) §5.2) |
| `Cross-Origin-Opener-Policy` | `same-origin` | No window handle across apps |
| `Referrer-Policy` | `no-referrer` | |
| `Permissions-Policy` | camera, microphone, geolocation off unless granted | Granted per app by the `media` and `geolocation` capabilities (later) |
| `X-Content-Type-Options` | `nosniff` | |

Further rules on app hosts ([research note](research/holding-artefacts.md) §5):

- **Service workers**: a request carrying `Service-Worker: script` is refused with 403 for any path other than `/_artefact/sw.js`, so an app (or injected code) cannot register its own worker that would outlive a restore and intercept `/_artefact/*`.
- **CDN scripts are pinned when a page is saved**: a `files_write` whose HTML loads an allowlisted CDN script without an exact version and an `integrity` attribute is refused, and the error gives the exact URL and SRI hash to use. The instance copies each pinned script into R2 by hash for the offline cache. A later CDN compromise cannot change a saved page.
- **The page is never rewritten**: the Worker serves the stored bytes plus the one injected runtime `<script>`, nothing else (not even `<title>`, which Claude's server rewrites). "Served = stored + one tag" is a test of the Worker (spike S1).
- `Cross-Origin-Resource-Policy: same-origin` on `/_artefact/*` responses; no COEP by default.

`connect-src` widens only through the `net` capability: `artefact.json` lists hosts, the owner grants them in the hub, and the CSP then names them. This is the one place where artefact diverges from artifacts by adding, not removing, power; it is a recorded capability with a grant.

**Path mode** (no custom domain): apps are served at `<base>/a/<app>/` with `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-downloads allow-modals` added (no `allow-same-origin`), so each page has an opaque origin and cannot touch the hub. The hub hands the page a short-lived app token through the URL fragment; the SDK uses it on the socket. `IndexedDB`, service workers and per-app install are unavailable, and the SDK says `fromCache` never happens.

## Auth

### Principals and levels

| Principal | How it proves itself | Level it holds in an app's rules |
| --- | --- | --- |
| Owner | Passkey on the base host, then an app session per app host | `owner` |
| MCP client (agent) | OAuth 2.1 access token, granted by the owner at `/oauth/authorize`; an agent principal `agt_…` per client and grantor (DEC-0008) | min(grantor, grant), so `owner` on the artefacts of its grant in v1 (it acts for the owner), lowered with `asLevel` to test rules; `self` rules still refuse it ([`mcp.md`](mcp.md) §2) |
| API token | `Authorization: Bearer q_…` | the level its scope names per app (`view`, `interact`, `admin`) |
| Ingestion | API token scoped to one hook | writes only through the hook's mapping, at `interact` |
| Guest (later, not v1) | Share link, then passkey or email | `view` or `interact` |
| Job | Runs inside the app's `ArtefactStore` | `admin` on its own app |

Levels and rules are those of the artifact `db` (see [`data-model.md`](data-model.md#access-rules)). `{self}` resolves to the principal's user id: the owner's id for the owner and for MCP grants made by the owner, the token's id for an API token.

### The owner (DEC-0003)

- **Setup**: `artefact deploy` generates a one-time setup code, stores its hash as a Worker secret (`SETUP_CODE_HASH`) and prints the setup URL. The first visit with the code registers the owner's first passkey and shows ten recovery codes (stored hashed). The setup route then refuses everything.
- **Sign-in**: WebAuthn (passkey) on the base host. A session is a row in D1 (`sessions`) and a cookie `__Host-q_session` (HttpOnly, Secure, `SameSite=Lax`, 30 days, sliding). More passkeys can be added from the hub.
- **Recovery**: a recovery code, or `artefact owner reset`, which needs the owner's Cloudflare credentials (wrangler) and issues a new setup code. The Cloudflare account is the root of trust: whoever controls it controls the data anyway.
- **Optional Cloudflare Access**: the owner may put Access in front of the base host's hub paths for a second factor policy. It must bypass `/mcp`, `/oauth/*`, `/.well-known/*`, `/api/v1/hooks/*` and the app hosts' `/_artefact/*`, or MCP clients and ingestion break. Documented, not required.
- WebAuthn verification library: `@simplewebauthn/server` works on WebCrypto; that it runs unmodified in workerd is **UNVERIFIED** (spike).

### MCP: OAuth 2.1 with `workers-oauth-provider`

`@cloudflare/workers-oauth-provider` wraps the Worker's default export. It serves `/oauth/token`, Client ID Metadata Document resolution, `/oauth/register` (dynamic client registration, deprecated, for older clients) and the metadata documents, and calls our handler for `/oauth/authorize` and for every request with a valid bearer token on the API route it protects (`/mcp`). It stores grants and hashed tokens in KV (`OAUTH_KV`), which is why artefact has a KV namespace.

- `/oauth/authorize` shows the consent page in the hub's style. It requires the owner session (passkey). The owner sees the scopes requested (sensitive ones marked, untickable) and chooses all apps or some apps. The choice becomes the grant's `props`, which the library passes to the MCP handler on every call.
- Access tokens are short-lived (1 hour) with refresh tokens; revoking a client in the hub deletes its grant through the library's API.
- The MCP handler follows the stateless `2026-07-28` revision with `createMcpHandler` from the official TypeScript SDK (an isolated server per request); `McpAgent` is deprecated. No MCP session state: every tool call is a self-contained request, and agent sessions are keyed by grant and idle gaps ([`mcp.md`](mcp.md) §1).
- `workers-oauth-provider` 1.x with `OAuthResourceServer` and Client ID Metadata Documents enabled; dynamic client registration stays for older clients (deprecated by the spec). Scopes are checked in artefact's code: the library advertises `requiredScopes` but does not enforce them.

### API tokens

- Created in the hub or by the CLI; shown once. Format `q_<26 chars id>_<32 bytes base64url secret>`; D1 stores the id, `SHA-256(secret)`, name, scopes, expiry, last use.
- Scopes are those of MCP grants ([`mcp.md`](mcp.md) §2: `artefacts:read`, `artefacts:write`, `data:read`, `data:write`, `rules:write`, `jobs:write`, `notify:send`, `tokens:write`), restricted to a list of apps, plus the level the token writes at (never `owner`). A hook token carries only `hooks:<app>/<hook>`.
- Checked by the Worker with an isolate-local cache of 60 s; revocation is effective within that window.

### Capability grants

An app declares capabilities in `artefact.json` (versioned with its files). Some take effect on declaration; some need the owner's grant once per app, in the hub. Until granted, `use(name)` resolves `null`, exactly like an artifact capability that is not granted.

| Capability | In-page name | Needs a grant | Why |
| --- | --- | --- | --- |
| Data | `db` | no | The app's own store |
| User | `user` | no | Id, level, `can(...)` |
| Room | `room` | no | Presence and ephemeral messages among the app's viewers |
| Downloads | `downloads` | no | Save a file from the page |
| Assets | `assets` | no | Uploads into R2 under the app |
| Model | `sample` | yes | Spends the owner's money; budget per app |
| Imports | `db.app(name)` | yes | Reads another app's exported collections |
| Network | (CSP `connect-src`) | yes | Lets the page reach listed hosts |
| Hooks | (server side) | yes | Opens an ingestion endpoint |
| Jobs | (server side) | yes, for `sample` and `http` jobs | Runs work without a viewer |

Writing an `artefact.json` that declares a new capability succeeds; the `files_write` result lists the capabilities waiting for the owner, and the hub shows them on the app. Restoring an earlier `artefact.json` from the history restores the earlier rules with it; grants stay recorded and apply again whenever the manifest declares the capability.

## Capabilities in the page

The page calls `await artefact.use(name)` (or `await claude.use(name)`, the same function) and gets the namespace or `null`. The surfaces copy the artifact runtime contract so that existing pages, prompts and skills work: `db` (`doc`, `collection`, `get`, `set`, `update`, `delete`, `where`, `orderBy`, `limit`, `onSnapshot`, `docChanges`, `metadata.fromCache`, `metadata.hasPendingWrites`, `acquire`, the error codes `invalid_argument`, `resource_exhausted`, `quota_exceeded`, `unavailable`, `revoked`, `not_granted`), `room` (`emit`, `on`, `presence`, `onPeers`, `join`), `sample` (`sample(input, opts)`, `onText`, `signal`, `tools`, `modelTier`, `cache`, `sample.json`), `user`, `assets`, `downloads`. artefact adds `db.app(name)` for imports.

`packages/contract` holds the TypeScript types of these namespaces; `templates/lifeos` must run unchanged against them, which a browser test of the template checks.

## MCP

The MCP server is specified in [`mcp.md`](mcp.md), which is authoritative for tool names, inputs and outputs. In short: Streamable HTTP at `<base>/mcp`, stateless (revision `2026-07-28`), twenty-four tools (`guide`, `artefacts_list`, `artefact_create`, `files_write`, `file_read`, `artefact_history`, `artefact_restore`, `artefact_move`, `artefact_preview`, `artefact_logs`, `data_get`, `data_list`, `data_query`, `data_write`, `data_str_replace`, `rules_set`, `capabilities_set`, `template_install`, `jobs_schedule`, `tokens_create`, `spaces_list`, `folders_list`, `folder_create`, `folder_update`) and resources (`artefact://guide`, `artefact://apps/{app}/instructions.md`, the manifest, inferred collection schemas).

What the architecture adds:

- `packages/mcp` defines the tools against a narrow port (`ArtefactsPort`, `DataPort`, `JobsPort`, `TokensPort`) that `apps/worker` implements with the registry and `ArtefactStore` RPC; the package never imports the Worker.
- File writes are live at once: `ArtefactStore.writeFiles` checks `baseChange`, validates the manifest, writes contents to R2 by hash, updates the file map, appends a history entry with the diff, and refreshes D1's copy. `artefact_history` and `artefact_restore` read and replay that history.
- `artefact_preview` renders a screenshot with Browser Rendering when the `BROWSER` binding exists, and otherwise returns the URL and the logs the runtime reported.
- `data_write` is `ArtefactStore.write` with `ifVersion` required on existing documents, so open pages update live (see [`realtime.md`](realtime.md#writes-from-mcp-and-the-api)).

## HTTP API and ingestion

The API is the contract's routes under `/api/v1`, JSON only, with the error body of the contract (`{ error: { code, message } }`). It covers what MCP covers, for the hub, the CLI and scripts. The hub is a client of this API like any other.

Ingestion (`POST /api/v1/hooks/:app/:hook`) takes data without the assistant:

| Field of a hook (in `artefact.json`, `hooks`) | Meaning |
| --- | --- |
| `name` | Path segment of the endpoint |
| `format` | `json` (an object or an array of objects), `form`, `csv` (header row) |
| `collection` | Target collection |
| `id` | A field (or a template like `{date}-{amount}-{label}`) whose value becomes the document id; makes re-sends idempotent. Absent: a fresh id per item |
| `fields` | Optional map renaming or typing fields (`number`, `date`, `string`) |
| `mode` | `set` (replace) or `merge` |
| `keepRaw` | Store the raw body in R2 for 30 days, for replay after a mapping fix |

An iOS shortcut posts `{"kg": 72.4}` to `/api/v1/hooks/lifeos/weight`; a bank export is a CSV posted to `/api/v1/hooks/lifeos/bank`. The mapping is declarative on purpose: there is no server-side app code in v1.

## Jobs

| Kind | Mechanism | Used for |
| --- | --- | --- |
| App jobs | The `ArtefactStore`'s single **alarm**, set to the earliest `next_run` of its jobs | The evening report, a daily reset, a weekly summary |
| Instance housekeeping | **Cron Triggers** declared in `wrangler.jsonc` (one schedule, hourly) | R2 garbage collection, expired sessions and tokens, repair of D1 file map copies, usage roll-up |

Cron Triggers are fixed at deploy time, so they cannot carry user-defined schedules; alarms can be set at run time, one per object, which is enough when the object keeps its own job table. Alarms are retried by the platform on failure (with backoff; the exact retry policy is **UNVERIFIED**), so a job must be safe to run twice: each run has an id derived from `(job, scheduled time)` and writes with it as idempotency key.

A job does one declared action, since apps have no server code:

| Action | Does |
| --- | --- |
| `sample` | Runs queries on the app's data, renders a prompt template with the results, calls the model, writes the answer to a document (`coach/today`) |
| `http` | Fetches a URL (GET or POST, host must be in the app's granted `net` list), writes the JSON response or a mapped part of it to a document |
| `write` | Writes a fixed document or applies a merge (a daily reset) |

Schedules are cron expressions with an IANA time zone (`0 21 * * *`, `Europe/Paris`) or a single date. Time zone support relies on `Intl` in workerd (believed complete, **UNVERIFIED**). Running app JavaScript on the server (Cloudflare's Worker Loader, if available by then) is out of v1 and would need its own decision.

## AI: the `sample` capability

- **Routing**: the Worker's `/_artefact/sample` (and job runs) call the Anthropic Messages API with the owner's key (`ANTHROPIC_API_KEY`, a Worker secret), streaming. The stream is sent with `Content-Encoding: identity` (or as SSE): otherwise the runtime compresses `text/plain` for browsers that send `Accept-Encoding: gzip` and the whole answer arrives in one chunk; test it with a browser, not curl (spike S1). With no key and the `AI` binding present, they call Workers AI; the model per tier is a setting.
- **Tiers**: `quick`, `default`, `complex` map to model ids in the instance settings; an explicit `model` from the page is honoured only if it is in the allowed list, as artifacts do (`modelApplied` reports what ran).
- **Tools**: `opts.tools` run in the page. The SDK runs the loop: the server returns tool calls, the SDK executes the page functions and sends the results back. The server never runs app code.
- **Budget and limits**: per app, a daily token budget (setting) and a rate limit; over budget, calls reject `rate_limited`. Usage is recorded per app per day in D1 and shown in the hub.
- **Caching**: `cache: true` keeps the answer for 5 minutes keyed by the input hash (in the `ArtefactStore`), as artifacts do. Cloudflare AI Gateway may sit in front for logs and caching; optional, off by default.

## PWA

- **Hub**: `manifest.webmanifest`, icons, and a service worker that caches the shell (Vite build output) and serves it offline; data screens say they are offline. The hub shows each artefact's history and each space's audit; it has no dedicated Agents section, since agents' actions appear in history, audit and presence ([DEC-0014](decisions/DEC-0014-spaces-and-tree.md)).
- **Each app**: `/_artefact/manifest.webmanifest` is generated from `artefact.json` (`name`, `short_name`, `icon`, `theme_color`, `start_url: "/"`, `display: "standalone"`), and the Worker injects the `<link rel="manifest">` with the SDK. `/_artefact/sw.js` is served with `Service-Worker-Allowed: /` and registered by the SDK at scope `/`. It precaches the live file list (the file map is the precache manifest, hashes as revisions) and serves the app shell offline; data offline is the SDK's IndexedDB cache ([`realtime.md`](realtime.md#offline-cache-in-the-page)).
- A change to the files is picked up on the next visit: the service worker compares the head change and refreshes its cache; an open page gets an `artefact:update` event it may show.
- iOS installs a home-screen web app per origin, which is why each app has its own. Push notifications are not in v1.

## Hosting modes

| | One-command deploy | Deploy to Cloudflare button | Local development |
| --- | --- | --- | --- |
| Command | `bunx artefact deploy` | the button in the README | `bun run dev` (`wrangler dev`) |
| Cloudflare account | the owner's (wrangler login, OAuth in the browser) | the owner's | none |
| Creates | D1, R2 bucket, KV namespace, secrets, Worker with its Durable Object migration, routes, wildcard DNS record | the same from `wrangler.jsonc` (automatic provisioning of D1, KV and R2 by the button: **UNVERIFIED** in detail); domain set up afterwards from the hub | local D1, R2, KV and Durable Objects (Miniflare) |
| Domain | asked interactively; writes `routes` (`<base>/*`, `*.<base>/*` with `zone_name`) and creates the `*` DNS record through the Cloudflare API | path mode until a domain is added | `localhost:8787` for the hub, `<app>.localhost:8787` for apps (browsers resolve `*.localhost` to loopback; Safari's behaviour **UNVERIFIED**) |
| Updates | `bunx artefact deploy` again: applies D1 migrations, deploys the new Worker; Durable Object schemas migrate on first access | redeploy from the forked repository | |

`artefact deploy` is a thin layer over wrangler: it checks the plan (Durable Objects with SQLite are assumed available on Workers Paid; Free plan support is **UNVERIFIED**), creates what is missing, sets `SETUP_CODE_HASH` and `SESSION_SECRET`, asks for the optional `ANTHROPIC_API_KEY`, deploys, prints the setup URL. Wildcard routes need a proxied wildcard DNS record, which wrangler does not create for routes, and Workers Custom Domains reject wildcards (checked, [research note](research/holding-artefacts.md) §4.4): hence a `*.<base>/*` route plus a proxied `*` record created through the API call, with a token limited to DNS on that zone, used once and not stored.

Nothing leaves the owner's account: no telemetry, no call home. `artefact export` writes every app's files, data and history as JSON plus files into a folder or an R2 object.

## Build order

1. **Contract and core**: path grammar, rules, query matching, `artefact.json` schema, wire messages. Fully testable without workerd.
2. **`ArtefactStore` and the socket**: documents, writes with per-document versions, history, subscriptions, the SDK's `db` against it, LifeOS running locally on `lifeos.localhost`. The proof that matters.
3. **Files and history**: R2 by hash, live file map, history with diffs, restore, SDK injection, CSP.
4. **Owner auth and the hub shell**: passkey, sessions, app hand-off, personal space and folders, hub lists (artefacts, history, previews).
5. **MCP with OAuth**: the tools above; Claude builds and edits an app end to end.
6. **Tokens and ingestion**, then **jobs**, then **`sample`**, then **PWA**, then **`room`**.
7. **`bunx artefact deploy`** and the button, tested on a fresh account.

## Open questions

| Question | Blocks | Known state |
| --- | --- | --- |
| Durable Object limits | step 2 | Checked in the [research note](research/holding-artefacts.md) §4.1: 10 GB SQLite per object (Paid), 8 MB per row, 32 MiB per received WebSocket message, 16 KiB attachment, 10 tags fixed at accept, 32,768 hibernatable sockets. Outgoing message size still to measure |
| MCP server library on Workers | step 5 | Resolved: `createMcpHandler` from the official SDK, stateless revision `2026-07-28`; spike the CIMD flow with Claude ([research note](research/holding-artefacts.md) §6.2) |
| WebAuthn library in workerd | step 4 | `@simplewebauthn/server` expected to work; spike |
| Free plan | deploy | Assume Workers Paid; document what breaks on Free once measured |
| Guests (share links, levels for other people) | after v1 | The rules language already has the levels; the principal and the invitation flow are missing |
| Server-side app code (Worker Loader or similar) | after v1 | Not needed by LifeOS; would replace declarative hooks and jobs for complex cases |
| `kind-app` as a package in v1, or only the kind interface implemented inside the Worker | step 1 | Resolved by the owner: the interface is in `packages/contract` (`kind.ts`), `app` implements it inside the Worker, and it moves to `packages/kind-app` with the second kind (DEC-0009) |
