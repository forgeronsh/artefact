+++
id = "DEC-0008"
title = "Agents are principals: their own identity, a role bounded by the person they act for, live presence, approvals for risky actions, attribution of every change"
status = "proposed"
kind = "security"
review_if = "the MCP specification adds a standard agent identity or on-behalf-of token, or guests arrive and the bound by the grantor proves too strict"
superseded_by = ""
amended_by = ["DEC-0013", "DEC-0014"]
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Amended by [DEC-0013](DEC-0013-change-history-not-versions.md) and [DEC-0014](DEC-0014-spaces-and-tree.md)**: there is no publish, so the examples below now say "no rule changes" and "every change"; agent changes are live, attributed and restorable from the history. Moving an artefact to another space joins the actions that need approval. The hub has no dedicated Agents section: agents appear in history, audit and presence. Agent sessions are keyed by grant and idle gaps, not by MCP session id, which the stateless MCP revision removed ([research note](../research/holding-artefacts.md) §4.3).

## Context

The concept wants any agent (Claude or another MCP client) to work on artefacts, several at once, next to people. DEC-0003 treats an MCP grant as acting at `owner` level on the apps of its grant, and records the grant in the audit. With guests, several agents and kinds edited live, "the assistant acts as the owner" no longer tells people who did what or stops an agent from doing something irreversible.

## Options

### A. Agents act as the person who granted them (impersonation)

- Pros: simplest; no new principal kind.
- Cons: history cannot tell a person from their agent; presence cannot show the agent; policies like "agents may only suggest" are impossible.

### B. Agents are principals of their own, bounded by their grantor

- Pros: identity per (client, grantor); history shows "Claude (for Ely)"; presence and sessions are visible; per-artefact policies and approvals can target agents; revoking a client removes exactly its access.
- Cons: one more principal kind in rules, audit and the hub; the bound min(grantor role, grant role) must be recomputed when the grantor's role changes.

### C. Agents as independent members with their own roles, not bounded

- Pros: flexible for service bots.
- Cons: a delegated agent could exceed the person who connected it. Kept only for service agents, which a space admin creates explicitly.

## Decision

Option B, with C for service agents.

- **Identity**: `agt_…` per (OAuth client registration, grantor); service agents are `agt_…` owned by a space with their own role, created from an API token marked `agent`.
- **Role**: min(grantor's role, grant's maximum role) per artefact; per-artefact policy may restrict agents further (suggest only, no rule changes).
- **Attribution**: every change, grant and share records `actor`, `on_behalf_of`, `session`, `surface`. v1 records them.
- **Presence**: the Worker emits the agent's presence into the target artefact's room on each mutating tool call (60 s), with a short description; the hub lists live sessions with a stop control.
- **Approvals**: making public, sharing, deleting an artefact, loosening rules, creating tokens, bulk deletes over 50 records and granting spending or network capabilities return `APPROVAL_REQUIRED`; only a person approves, in the hub. v2.

## Consequences

- DEC-0003's "MCP grant → `owner`" becomes "MCP grant → min(owner, grant)" which is `owner` in v1 with one owner: no behaviour change in v1, a different rule later.
- The change feed and audit gain `on_behalf_of` and `session` columns in v1.
- MCP errors gain `APPROVAL_REQUIRED` (v2); tools that can trigger it document it.
- Whether MCP clients act on notifications (an agent mentioned in a comment) is client-dependent and stays an open question.
