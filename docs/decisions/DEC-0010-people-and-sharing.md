+++
id = "DEC-0010"
title = "Sharing reuses the four levels: roles viewer, commenter, editor, admin, owner; visibility private, link or public; spaces carry default roles"
status = "proposed"
kind = "security"
review_if = "a second owner per instance or groups of people are needed"
superseded_by = ""
amended_by = ["DEC-0014"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Amended by [DEC-0014](DEC-0014-spaces-and-tree.md)**: an instance has members (`admin` or `member`); spaces are `personal`, `organisation` or `shared` and have members with roles instead of a single default role; space membership gives access to the artefacts in the space; per-artefact sharing beyond the space stays. The effective role rule is unchanged.

## Context

Several people working on artefacts is part of the concept; v1 has one owner. The rules language already has levels `view < interact < admin < owner` and `self` (copied from Claude artifacts), chosen so that rules keep their meaning when guests arrive (sdk.md §1). People expect sharing like Docs or Notion: roles, link sharing, public pages.

## Options

### A. A new permission system per kind

- Pros: precise per kind.
- Cons: rules written in v1 lose their meaning; every kind defines its own roles; agents learn several systems.

### B. Roles as names for the existing levels, plus a comment permission

- Viewer = `view`; Commenter = `view` + comment; Editor = `interact`; Admin = `admin`; Owner = `owner`. Visibility `private`, `link` (a role, optional expiry), `public` (view only). Spaces give a default role to their members; an artefact can be restricted to its own members.
- Pros: one model for rules, sharing and agents; what Editor means per kind is a short table (for an app: use it and write data the rules allow; admin edits its source).
- Cons: "Editor" on an app means using it, not editing its code, which needs explaining; no custom roles.

## Decision

Option B. Effective role = highest of space role and artefact role, unless the artefact is restricted. Anonymous visitors are the principal `anon` at `view` (or `interact` on a collection a public form opens). Guests sign in with a passkey after an invitation link; email is optional.

## Consequences

- v1 has only the owner, agents and tokens; the columns for spaces exist (DEC-0006).
- v2 adds D1 `members`, `spaces`, `share_links`, `notifications`.
- Public artefacts skip the sign-in hand-off of DEC-0002 and must not expose `db` writes beyond what rules open to `anon`.
