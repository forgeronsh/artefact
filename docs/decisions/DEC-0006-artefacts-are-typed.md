+++
id = "DEC-0006"
title = "Artefacts are typed; apps are the first kind, on a registry and an MCP surface that are generic from v1"
status = "proposed"
kind = "architecture"
review_if = "a second kind is still not planned a year after v1, or a kind cannot fit the registry without a new table per kind"
superseded_by = ""
amended_by = ["DEC-0013", "DEC-0014"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Partly superseded by [DEC-0013](DEC-0013-change-history-not-versions.md)**: `versions.type` and the tools `artefact_versions`, `artefact_publish`, `artefact_rollback` and the scope `artefacts:publish` are replaced by one change history (`artefact_history`, `artefact_restore`). The space and folder columns now follow [DEC-0014](DEC-0014-spaces-and-tree.md). The rest stands.

## Context

The owner widened the concept: an instance holds artefacts, of which apps are one kind; documents, slides, databases, whiteboards and others come later ([`concept.md`](../concept.md)). v1 still builds only apps. The design so far names everything after apps: the D1 table `apps`, the Durable Object `AppStore`, MCP tools `app_*` and scopes `apps:*`. Nothing is built yet, so renaming costs only documents now and a migration of every instance later.

## Options

### A. Keep the app model; add other kinds as separate subsystems later

- Pros: no change now; each kind designed freely when it comes.
- Cons: every kind repeats identity, origins, access, versions, comments, activity and MCP plumbing; the hub lists several unrelated things; a later merge migrates live data on every instance.

### B. One generic artefact model with a `kind`, apps as the first kind

- Pros: identity, origin, access, versions, attribution, export and the generic MCP tools are written once; a new kind adds a package, not a subsystem. Matches Claude artifact types, which share one artifact shell and differ by type.
- Cons: v1 carries a few columns and names it does not need yet (`kind`, `space_id`, `folder_id`, `versions.type`); the generic MCP tool names are longer than the app-specific ones.

### C. Fully generic now: build the kind plugin host, spaces, folders and sharing in v1

- Pros: nothing to add later.
- Cons: delays the only kind that matters now for features with no user yet. Rejected.

## Decision

Option B.

- D1 `apps` becomes `artefacts` with `kind` (`"app"` in v1), `kind_version`, `space_id` (one implicit space), `folder_id` (nullable). `versions` gains `type` (`"files"` in v1).
- The Durable Object class is `ArtefactStore`, keyed by the artefact id (the documents of this repository say `ArtefactStore`; DEC-0001 and DEC-0004 still say `AppStore`, which is the same class).
- Every artefact has its own origin `<slug>.<base>` (DEC-0002 unchanged, applied to all kinds).
- MCP has generic tools (`artefacts_list`, `artefact_create { kind }`, `artefact_versions`, `artefact_publish`, `artefact_rollback`, `artefact_preview`, `artefact_logs`), content-model tools (`files_write`, `file_read`, `data_*`, `rules_set`) and, later, kind tools. Scopes become `artefacts:read|write|publish` and stay `data:read|write`, `rules:write`, `jobs:write`, `notify:send`, `tokens:write`; `share:write` and `comments:write` come with sharing and comments.
- The in-page contract (`artefact.json`, `use(name)`) is unchanged: it is the app kind's runtime, which later kinds' viewers reuse.

## Consequences

- [`ARCHITECTURE.md`](../ARCHITECTURE.md), [`data-model.md`](../data-model.md), [`mcp.md`](../mcp.md) and [`sdk.md`](../sdk.md) use the generic names; app-only behaviour stays described as the `app` kind.
- The hub lists artefacts with a kind column from v1, even with one kind.
- The kind contract (DEC-0009) must be at least an interface in v1 so the `app` kind does not leak into the core.
