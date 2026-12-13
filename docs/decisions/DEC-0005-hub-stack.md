+++
id = "DEC-0005"
title = "The hub is a React single-page app built with Vite, using @forgeron/ui, served as static assets by the one Worker"
status = "proposed"
kind = "architecture"
review_if = "@forgeron/ui ships a framework-free build that covers the hub's components, or the hub needs server rendering"
superseded_by = ""
amended_by = []
+++

- **Date**: 13/12/2026 · **Status**: Proposed

## Context

The hub is the owner's home from day one: a Linear-like layout (rail, sidebar, list rows opening a detail panel, breadcrumbs) in the Forgeron UI visual language, with app previews in iframes, a data browser, versions, grants, tokens, jobs, hooks and settings. It must be installable (PWA) and work on a phone. `@forgeron/ui` is a React library in shadcn shape with tokens and `atoms.css`. The apps themselves are buildless; the question is only the hub. One or two developers maintain it.

## Options

### A. React SPA built with Vite, `@forgeron/ui`, static assets of the Worker

- Pros: uses the design system as written (React components, tokens), so the hub looks like Forgeron with no porting. Vite is the build StackForge already uses; a PWA plugin and a dev server with hot reload come with it. The typed API client from `packages/contract` is used directly. Served by the same Worker (Workers Static Assets), so still one deployable.
- Cons: a build step in the repository (not on the server); a React bundle to keep small; the hub's dev server and `wrangler dev` run side by side in development (Vite proxies `/api` to wrangler).

### B. Buildless hub (HTML, ES modules, `atoms.css` only), like the apps

- Pros: dogfoods the app model; no build; tiny.
- Cons: `@forgeron/ui`'s components are React; without them the hub re-implements lists, panels, dialogs, command menu and forms by hand; slower to build and to keep consistent with the design system.

### C. The hub as a quickapp app (an app hosted by the instance itself)

- Pros: maximum dogfooding; the hub updates like any app.
- Cons: the hub manages auth, tokens and grants, so it would need powers no app has; a broken hub version could lock the owner out. Rejected for v1.

### D. Server-rendered hub (Hono JSX or Astro) in the Worker

- Pros: no client bundle for simple pages; fast first paint.
- Cons: the hub is interactive (live lists, previews, data browser over WebSocket); islands bring back a client build anyway; `@forgeron/ui` targets client React.

## Decision

Option A. `apps/hub` is a Vite + React single-page app using `@forgeron/ui`, its tokens and `atoms.css`, a small router, and the typed client of `packages/contract`. It is built into static assets that `apps/worker` serves on the base host, with an `index.html` fallback for client routes. A Vite PWA setup provides the manifest and the shell service worker. Until `@forgeron/ui` is published on npm, its components come from the shadcn registry of `ui.forgeron.sh` at a recorded version.

## Consequences

- The build order of the Worker includes the hub build (moon task dependency) before `wrangler deploy`.
- The hub is a client of the public API like the CLI and MCP; nothing is hub-only on the server except the passkey and consent pages, which are rendered by the Worker (small HTML, no React) so that OAuth works without the SPA.
- Bundle size is watched in CI (a budget, for example 250 kB gzipped for the first load).
- The app previews in the hub are iframes of the app origins (DEC-0002); the hub never runs app code in its own origin.
