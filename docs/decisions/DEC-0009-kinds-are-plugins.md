+++
id = "DEC-0009"
title = "A kind is a plugin of two halves built into the instance: a core half in the Worker and a viewer half served on the artefact's origin"
status = "proposed"
kind = "architecture"
review_if = "sandboxed server code (Worker Loader or similar) becomes available and third-party kinds are wanted"
superseded_by = ""
amended_by = []
+++

- **Date**: 13/12/2026 · **Status**: Proposed

## Context

Kinds must be added later without touching the core (registry, store, auth, MCP host, API, hub shell). Forgeron's editors already use a minimal core with plugins of two halves (StackForge DEC-0152, DEC-0154, DEC-0155): a core half with no React or DOM, an editor half for the browser, unknown items kept as placeholders. Claude artifact types work as a viewer page shipped by the type plus content written by agents.

## Options

### A. Kinds hard-coded in the core

- Pros: fastest for one kind.
- Cons: every kind edits routing, MCP, the hub and the store; the core grows with each kind.

### B. Kinds as packages with a core half and a viewer half, compiled into the instance

- Pros: the core sees only an interface (model, schema, migrate, toText, references, views, agent tools, exports, anchors); the viewer runs on the artefact's own origin with the same runtime as apps, so isolation is unchanged; the hub renders kinds from declarative data and iframes the viewer, importing no kind code.
- Cons: a kind needs a release of the instance; the interface must be right before the second kind.

### C. Kinds loaded at run time, possibly from third parties

- Pros: an ecosystem without releases.
- Cons: running third-party code in the Worker needs a sandbox (Worker Loader or similar, availability **UNVERIFIED**); a supply-chain risk on the owner's data. Rejected for now.

## Decision

Option B. Kinds live in `packages/kind-<id>`; the Worker's kind list registers them (one line per kind). The viewer half is built into static assets at `/_artefact/kinds/<id>/<version>/`. An artefact whose kind is not installed stays listed, read-only, with its raw content exportable. The `app` kind is the degenerate case: its viewer is the app's own files.

## Consequences

- v1 defines the interface; `app` implements it (as `packages/kind-app` or inside the Worker, decided at build step 1).
- Dependency rules: a kind's core half imports `contract` and `core` only; its viewer half never runs in the hub's origin.
- MCP tool lists depend on installed kinds; they stay static per release (`listChanged: false`).
