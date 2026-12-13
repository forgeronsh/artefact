+++
id = "DEC-0007"
title = "Each kind picks one of three content models: files, records or text; only rich text uses a CRDT"
status = "proposed"
kind = "architecture"
review_if = "a records kind loses edits that users notice, or a CRDT library for Durable Objects becomes standard enough to use for everything"
superseded_by = ""
amended_by = ["DEC-0013"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Partly superseded by [DEC-0013](DEC-0013-change-history-not-versions.md)**: the three content models stand, but `files` no longer has a draft, `baseRev` or immutable versions, and `records` and `text` no longer have checkpoints. Every model has one live state and the same append-only history (text diff for files, field-level patch for records, block-level diff for text); agents use `baseChange` or `ifVersion` as a technical guard.

## Context

Kinds differ in how several people and agents edit them at once: an app's source is code that should change in reviewed steps; a slide deck, a board or a database is many small items; a document is text where two people type in the same paragraph. One or two developers maintain the engine, so every collaboration engine is a cost to build, test and migrate. v1 already designs two engines: files with a draft and immutable versions (R2 and D1), and a document store with per-record versions and live snapshots (`ArtefactStore`, DEC-0001, DEC-0004).

## Options

### A. A CRDT (Yjs or Automerge) for every kind

- Pros: one model; offline merges; no conflicts.
- Cons: agents and the API cannot use the `ifVersion` read-then-write safety that protects data from stale agent writes; queries, rules and indexes over CRDT state need a projection into SQL anyway; app data would need a second engine; app source as a CRDT makes no sense (code is published in steps).

### B. Records with per-record versions for everything, including text

- Pros: one engine, the one v1 builds.
- Cons: two people editing the same paragraph lose characters; a document editor without real co-editing falls short of what people expect from Docs.

### C. Three models, chosen per kind

- `files`: draft, `baseRev`, immutable versions (app, site, design system, motion, file).
- `records`: per-record `version`, `ifVersion` for agents and the API, per-field last-writer-wins for pages, leases for long tasks (database, sheet, slides, whiteboard, diagram, design, dashboard, form).
- `text`: Yjs document persisted in the artefact's `ArtefactStore`, on the same socket (document).
- Pros: two of the three engines exist in v1; the third is added once, for the kind that needs it, and `@forgeron/richtext` already wires Yjs. Per-item last-writer-wins is what canvas tools such as tldraw and Figma are reported to use (**UNVERIFIED** in detail).
- Cons: three behaviours to explain to agents; comments anchor differently per model; text inside records (a sticky note) is last-writer-wins.

## Decision

Option C. A kind declares its model in its core half (DEC-0009). Versions use one table with a `type` (`files` or `checkpoint`); checkpoints of `records` and `text` are exports in R2.

## Consequences

- v1 builds `files` and `records` as designed; `text` is v3 and needs a spike: Yjs and the ProseMirror model in workerd for server-side agent edits (**UNVERIFIED**).
- Agents never speak Yjs: `text` kinds expose block-level ops (`doc_edit`) that the store applies as Yjs transactions.
- Field-level merge for page writes on `records` kinds is the existing `merge` op; per-user undo over shared records is a design task for the canvas kinds.
