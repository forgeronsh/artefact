+++
id = "DEC-0002"
title = "Each app runs on its own subdomain origin; path mode with an opaque sandbox is the fallback without a domain"
status = "proposed"
kind = "architecture"
review_if = "per-app PWA and offline are dropped, or Cloudflare offers wildcard hostnames on workers.dev"
superseded_by = ""
amended_by = ["DEC-0013"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Partly superseded by [DEC-0013](DEC-0013-change-history-not-versions.md)**: there are no versions or drafts, so the version hosts (`v<n>--<app>.<base>`) and the draft host (`draft--<app>.<base>`) are dropped. Each artefact has exactly one origin, `<slug>.<base>`. The rest of this decision stands.

## Context

artefact serves HTML written by an assistant, often loading CDN libraries and rendering user data (journal entries, bank labels). Apps must not reach each other's data or the hub's session. The brief also asks that each app be installable on its own as a PWA and that apps work offline, which needs a service worker and IndexedDB. Claude artifacts run on a separate user-content domain inside a sandboxed frame; StackForge views (D-016) are served with `CSP: sandbox` without `allow-same-origin`, an opaque origin.

## Options

### A. One subdomain per app (`<app>.<base>`), real origin, strict CSP

- Pros: the browser separates apps (cookies, storage, service workers, sockets) with no code of ours. Service worker, IndexedDB and add-to-home-screen work per app. Version previews get their own hosts (`v<n>--<app>.<base>`). The page is a normal top-level document; no `postMessage` bridge.
- Cons: needs a domain on a Cloudflare zone, a wildcard DNS record and a wildcard route; two-level subdomains need a paid certificate (**UNVERIFIED** pricing). App hosts are same-site with the hub, so the hub must use host-only cookies and check `Origin` on writes (SameSite does not protect between subdomains).

### B. Path per app (`<base>/a/<app>/`) with `CSP: sandbox` (opaque origin), like StackForge views

- Pros: works on `workers.dev` with no domain; strong isolation from the hub (opaque origin, no cookies).
- Cons: an opaque origin cannot use IndexedDB, `localStorage` or service workers, and cannot be installed as its own PWA; credentials must travel as tokens in the page; some libraries break in an opaque origin. Fails two brief requirements (offline, per-app install).

### C. Path per app with `allow-same-origin` (or no sandbox)

- Pros: simplest; offline works at the origin level.
- Cons: every app shares the hub's origin: any app can read the hub's storage, call the API with the owner's cookie and read other apps' caches. Rejected.

### D. Apps on a second registrable domain (`<app>.<apps-domain>`, hub on another domain)

- Pros: like A, and apps become cross-site to the hub, so SameSite cookies protect the hub too (what Claude does with its user-content domain).
- Cons: the owner must own and configure two domains; one more step in a one-command deploy. Kept as an option the CLI accepts (`--apps-domain`), not the default.

## Decision

Option A by default: each app on `<app>.<base>`, versions on `v<n>--<app>.<base>`, draft on `draft--<app>.<base>`, all one label deep. The hub embeds apps only as iframes of those origins (`frame-ancestors <base>`). Apps get a strict CSP with `connect-src 'self'`, widened only through the granted `net` capability. Hub and app cookies are host-only (`__Host-`), and hub writes require a matching `Origin` and JSON. Option D is supported for owners who want cross-site separation. Option B is the fallback ("path mode") when no domain is configured, with offline and per-app install disabled.

## Consequences

- `artefact deploy` asks for a domain and sets up routes and the wildcard DNS record; the recommended setup is a dedicated domain used at its apex.
- The sign-in hand-off (hub to app host, one-time code, host-only app session) is part of v1.
- The SDK has two modes (origin and path); the path mode is tested but second-class.
- Local development relies on `*.localhost` resolving to loopback.
- A future multi-person instance can move apps to a second domain (option D) without changing the app contract.
