+++
id = "DEC-0011"
title = "An embed is an iframe of the target artefact's own origin; reading another artefact's data is an export and import grant"
status = "proposed"
kind = "architecture"
review_if = "same-site iframes lose their cookies in a target browser, or embeds need to be rendered server-side (PDF export of a document with live blocks)"
superseded_by = ""
amended_by = ["DEC-0013"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Partly superseded by [DEC-0013](DEC-0013-change-history-not-versions.md)**: there are no versions, so an embed cannot pin one (`?v=3` is dropped); an embed always shows the target's live state. References are extracted after each change instead of on publish or checkpoint.

## Context

Artefacts refer to each other: a document embeds a live app view, a dashboard reads an app's collections, a database shows another artefact's collection as a grid. Apps already share data through declared exports and owner-approved imports ([`data-model.md`](../data-model.md#cross-app-sharing)), and every artefact has its own origin (DEC-0002).

## Options

### A. Render embedded content inside the host's page (shared component or HTML injection)

- Pros: one document, seamless layout, easy printing.
- Cons: the target's code would run in the host's origin, breaking isolation between artefacts; access checks would be the host's, not the viewer's on the target.

### B. Embed as an iframe of the target's view URL; data through export and import grants

- Pros: isolation holds; the viewer's own role on the target applies (a placeholder when they have none); the target's realtime works inside the frame; data links reuse the existing grant model and its level `min(principal, export)`.
- Cons: frame sizing needs a small protocol (the frame posts its height); printing and PDF export of a host with embeds needs Browser Rendering to load the frames; Safari's treatment of same-site frames with partitioned storage is **UNVERIFIED**.

## Decision

Option B. Views are URLs with parameters (`?view=board`); embeds show the live state. Mentions are `artefact://<id>` references rendered as chips. Each kind's core half extracts references, stored in D1 `links` for backlinks. Exports and imports apply to any artefact with a store, not only apps.

## Consequences

- The runtime gains an embed mode (no chrome, height reporting) and the hub's iframe rules extend to artefact origins framing each other (`frame-ancestors` lists the base and `*.<base>` for embeddable views).
- `db.app(name)` generalises to any artefact with exports; the name may stay for compatibility.
