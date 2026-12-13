+++
id = "DEC-0014"
title = "An instance is one organisation with members and administrators; artefacts live in personal, team or shared spaces, inside a folder tree, under a stable id"
status = "accepted"
kind = "product"
review_if = "groups of people are needed inside teams, one instance must serve several organisations, or an artefact must live in several spaces at once"
superseded_by = ""
amended_by = []
# Amended in place on 13/12/2026 (owner): "organisation spaces" became teams of the one organisation of the instance.
+++

- **Date**: 13/12/2026 · **Status**: Accepted (owner decision) · **Amended** 13/12/2026: organisation spaces become **teams**

## Context

[DEC-0010](DEC-0010-people-and-sharing.md) gave spaces a default role and left their kinds open; v1 has one implicit space and an unused `folder_id`. The owner's decision, in his words (translated): "An artefact instance has members and an administrator. Each member has a personal space. There are also organisation spaces configured by the administrator, and shared spaces that members can freely create (for a team) with chosen people. Inside a space there is a real tree of folders, like Drive. Every artefact has a unique stable id, so it can be traced even if it moves between folders or spaces. By default a new artefact goes into the creator's personal space, at the root."

Amendment, same day, also in the owner's words (translated): "Organisation spaces become Teams. There is one organisation per instance (for example EDICIA) and inside it several teams (Direction, Produit, Qualité, IA)." The instance itself is the organisation; there is no organisation object above it and no second organisation in an instance.

## Options

### A. Flat spaces with tags, no folders

- Pros: least to build.
- Cons: not what was asked; a library of hundreds of artefacts needs a tree.

### B. Notion-like spaces of three types, each with a Drive-like folder tree

- Pros: matches how people already organise work; access follows the space; a folder is just a parent id.
- Cons: three space types to explain; moving between spaces changes access and must be visible.

### C. One global tree with access per folder (Drive's shared folders)

- Pros: one structure.
- Cons: access inherited through arbitrary folders is hard to reason about; Notion-style spaces make "who sees this" one question. Rejected.

## Decision

Option B.

- **The instance is the organisation.** One deploy serves one organisation (EDICIA); its name is the instance name. Another organisation deploys its own instance.
- **Instance members.** Every person in the instance is a member with an instance role: `admin` (configures the instance, creates teams, invites people), `member` (joins teams, creates shared spaces) or `guest` (only the shared spaces and artefacts it is invited to; v2). The person who deploys is the first admin. v1 has only that admin.
- **Spaces** `{ id, type, name, members with roles }`:
  - `personal`: one per member, created with the member; only that member is in it.
  - `team`: a group of the organisation, created and configured by an admin (name, description, members, their roles), for example "IA" or "Qualité" in EDICIA. A team admin manages its members afterwards.
  - `shared`: created freely by any member, with the people they choose, for example a side project or a couple; the creator is its first space admin.
- **Folders** `{ id, space_id, parent_id, name }` form a real tree inside a space (`parent_id` null at the root). A folder never spans spaces.
- **Artefacts** have a stable id (`art_…`) that never changes, whatever moves. `space_id` is required, `folder_id` is null at the root of the space. The slug (origin) does not change on a move either.
- **Default placement**: a new artefact goes to the root of its creator's personal space; for a delegated agent, the personal space of the person it acts for. `artefact_create` takes an optional `space` and `folder`.
- **Access**: membership of a space gives its role on every artefact in it. Per-artefact sharing beyond the space stays possible (artefact members, link, public), and an artefact can still be restricted to its own members ([DEC-0010](DEC-0010-people-and-sharing.md)).
- **Moves** (folder to folder, space to space) are history entries of the artefact ([DEC-0013](DEC-0013-change-history-not-versions.md)) and audit entries of both spaces. Moving to another space needs admin on the artefact and editor on the target space; for agents it needs approval once approvals exist (v2), because it changes who can see the artefact.
- **Agents** stay principals ([DEC-0008](DEC-0008-agents-are-principals.md)), but the hub has no dedicated "Agents" section: their actions appear in history, audit and presence, and their grants under access settings.

## Consequences

- D1 gains `members` (instance members and roles), `spaces` with a `type`, `space_members`, `folders`; `artefacts.space_id` and `folder_id` keep their meaning. v1 creates the admin's personal space and lets folders be used in it; teams and shared spaces come with people in v2.
- MCP gains `spaces_list`, `folders_list`, `folder_create`, `folder_update` (rename, move, delete when empty) and `artefact_move` ([mcp.md](../mcp.md)).
- Amends [DEC-0010](DEC-0010-people-and-sharing.md): "spaces carry default roles" becomes "spaces have members with roles", with space types `personal | team | shared` as above. The effective role rule is unchanged.
- Open: what happens to a member's personal space when the member leaves (proposal: the admin moves its artefacts to another space or deletes them after 30 days).
