+++
id = "DEC-0013"
title = "An artefact has one live state and an append-only history of changes; there are no versions, drafts, publish or review"
status = "accepted"
kind = "product"
review_if = "history storage grows past what compaction keeps cheap, or a real case appears where a change must be prepared out of sight before people see it"
superseded_by = ""
amended_by = []
+++

- **Date**: 13/12/2026 · **Status**: Accepted (owner decision)

## Context

The design so far copied Claude artifacts' publish model for `files` kinds: one mutable draft, `artefact_publish` freezing it into an immutable numbered version with its own preview origin (`v<n>--<slug>`, `draft--<slug>`), a live pointer, `artefact_rollback`, and named checkpoints for `records` and `text` kinds ([DEC-0002](DEC-0002-app-origin-isolation.md), [DEC-0007](DEC-0007-collaboration-model-per-kind.md)).

The owner's decision, in his words (translated): "We want a history of changes, with the delta, to go back if needed. But keep it simple. Claude artifacts have no version workflow for the person; versions annoy everybody. As soon as there is a modification, it is accepted. What gives safety is looking at an audit, not controlling it with a publish step: that adds real complexity. So no version system: a document is one live state, and there is a history of modifications."

## Options

### A. Keep drafts, publish and versions (the previous design)

- Pros: a change can be tested on a preview origin before people see it; rollback is a pointer move.
- Cons: two states to explain (draft and live), three extra origins per artefact, a publish step people and agents forget or fight with, `baseRev`, `draftRev` and `expectLive` to carry, and a second mechanism (checkpoints) for records and text. Nobody asked for it.

### B. One live state and an append-only change history

- Pros: one state, one origin, one concept ("what changed, who did it, undo it"). The same history covers files, records, text, moves and settings. Safety comes from seeing every change and undoing it in one call.
- Cons: a broken change is live at once; there is no place to try a change out of sight. Agents must preview the live state after writing and restore if it broke.

### C. History plus optional drafts for those who want them

- Pros: both worlds.
- Cons: keeps all the complexity of A for a case nobody asked for. Rejected.

## Decision

Option B.

- **One live state.** An artefact is its current files, records or text. Every change, by a person, an agent, a hook or a job, applies immediately.
- **A history entry per change**, append-only, in the artefact's `ArtefactStore`:
  `{ id, at, actor, on_behalf_of, session, surface, summary, diff, size }`.
  - `actor` is a person or an agent (`agt_…`); `on_behalf_of` is the person a delegated agent acts for.
  - `diff` is a text diff with before and after hashes for each file (`files`), a field-level patch with before and after values for each document (`records`), a block-level diff plus the Yjs update for `text`, and the old and new values for metadata (title, move, sharing, rules, capabilities).
  - `size` is the bytes the entry stores, so the hub can show and later compact heavy history.
- **Restore** never rewrites history. `artefact_restore` either undoes one change (applies its inverse) or brings the artefact, or a set of its files or paths, back to its state as of a change; both are a new change, attributed to whoever restored.
- **The audit is the safety.** The hub shows the history per artefact and per space, with diffs and a restore button. There is no draft, no publish, no review step and no "in review" state.
- **One origin per artefact.** `v<n>--<slug>` and `draft--<slug>` hosts are dropped.
- **A technical guard for agents, not a version.** Agent and API writes carry `baseChange`, the id of the last change they saw; a write is refused with `CONFLICT` when a later change touched the same file (files) or document (records, through `ifVersion` as before), so an agent never overwrites a newer human edit it has not read. Pages keep last-writer-wins. People never see this id.
- **Storage.** History rows live in the `ArtefactStore` SQLite. File contents stay content-addressed in R2 (`files/<sha256>`), so a file entry stores a unified text diff plus before and after hashes, and any past file can be read back. Retention: keep everything; compact later (merge old consecutive entries of one actor, drop page-write detail older than a year) only if size requires it.

## Consequences

- MCP: `artefact_publish`, `artefact_versions` and `artefact_rollback` are replaced by `artefact_history` and `artefact_restore`. `files_write`, `rules_set` and `capabilities_set` apply at once. The scope `artefacts:publish` disappears. `baseRev`, `draftRev` and `expectLive` become one `baseChange` ([mcp.md](../mcp.md)).
- Data model: D1 `versions` is dropped; the live file map is held by the `ArtefactStore` and copied to D1 `artefacts.files` for serving; the `changes` table becomes `history` and is kept, not pruned at 7 days ([data-model.md](../data-model.md)).
- `artefact.json` is validated on every write that touches it; a write that would make it invalid is refused, so the live manifest is always valid. Rules, jobs and hooks declared in it apply from the change that writes them.
- The runtime's `update` event fires when the live files change; health records are kept per change ([DEC-0012](DEC-0012-renderers-report-health.md)).
- Superseded: the version and draft origins of [DEC-0002](DEC-0002-app-origin-isolation.md), the `versions.type` column of [DEC-0006](DEC-0006-artefacts-are-typed.md), the draft, publish and checkpoint parts of [DEC-0007](DEC-0007-collaboration-model-per-kind.md), "agents may not publish" in [DEC-0008](DEC-0008-agents-are-principals.md), version pins in embeds in [DEC-0011](DEC-0011-embeds-and-data-links.md), and §11 "Versions, drafts and review" of [concept.md](../concept.md). Each is marked where it stands.
- Accepted risk: a bad change is live until someone restores it. Agents preview after writing and restore themselves when the health record fails.
