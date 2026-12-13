+++
id = "DEC-0003"
title = "The owner signs in with a passkey; MCP uses OAuth 2.1 through workers-oauth-provider; scripts use scoped API tokens"
status = "proposed"
kind = "security"
review_if = "guests are added, or a second owner is needed"
superseded_by = ""
amended_by = []
+++

- **Date**: 13/12/2026 · **Status**: Proposed

> **Updated** from the [research note](../research/holding-artefacts.md) §4.3: MCP follows the stateless revision `2026-07-28`; `workers-oauth-provider` 1.x with `OAuthResourceServer` and Client ID Metadata Documents is the registration path, dynamic client registration stays only for older clients (deprecated by the spec), and scopes are checked in artefact's code because the library does not enforce them. The instance now has members and an admin ([DEC-0014](DEC-0014-spaces-and-tree.md)); the owner described here is the first admin.

## Context

One owner per instance in v1. Three kinds of client: the owner's browsers (hub and apps, on phone and laptop), MCP clients (Claude first, which expects OAuth 2.1 with dynamic client registration for remote servers), and scripts and devices (iOS shortcuts, a scale, a bank export) that need a static credential. The instance is self-hosted on the owner's Cloudflare account, so whoever controls that account already controls the data.

## Options

### A. Passkey (WebAuthn) built into artefact

- Pros: no external dependency or account; phishing-resistant; works on iOS and Android as the PWA's sign-in; sessions in D1 under our control; the same session drives the OAuth consent page.
- Cons: we implement registration, sign-in and recovery; a WebAuthn library must run in workerd (`@simplewebauthn/server`, expected, **UNVERIFIED**); recovery needs a path (recovery codes, CLI reset).

### B. Cloudflare Access (Zero Trust) in front of the Worker

- Pros: no auth code for the hub; identity providers and policies come for free; free tier for small teams (limits **UNVERIFIED**).
- Cons: must be bypassed for `/mcp`, OAuth endpoints, ingestion and app socket paths, which leaves most of the surface to our own auth anyway; adds a Zero Trust setup step to the one-command deploy; the identity is a JWT header we still map to the owner; harder to test locally.

### C. OAuth sign-in with GitHub or Google

- Pros: familiar; no passkey code.
- Cons: an OAuth app to register per instance (client id and secret) before the first sign-in, which breaks one-command deploy; a dependency on a third party to reach one's own data.

### D. Shared password or static admin token

- Pros: trivial.
- Cons: phishable, reused, and a static secret in a browser. Rejected for the owner; kept only as the scoped API token for scripts.

## Decision

- **Owner**: option A. Setup with a one-time code printed by `artefact deploy`, first passkey, ten recovery codes; `__Host-q_session` cookie, 30 days sliding. `artefact owner reset` (needs the owner's Cloudflare credentials) issues a new setup code. Cloudflare Access (option B) is documented as an optional extra layer on the hub paths, with the bypass list.
- **Apps**: host-only app sessions created by a hand-off from the hub (one-time code, 60 s), so each app origin has its own cookie (DEC-0002).
- **MCP**: OAuth 2.1 with `@cloudflare/workers-oauth-provider` (dynamic client registration, PKCE, refresh tokens, grants in KV). The consent page requires the owner's passkey session and records the scopes and the apps granted as the grant's `props`.
- **Scripts and devices**: API tokens `q_<id>_<secret>`, shown once, stored hashed, with scopes per app and level, optional expiry; a hook token is limited to one hook.

## Consequences

- KV is provisioned for the OAuth library.
- We own passkey and recovery flows and their tests; a spike checks the WebAuthn library in workerd before step 4.
- The levels of the access rules (`view`, `interact`, `admin`, `owner`) map onto principals: owner → `owner`, MCP grant → `owner` on the apps of its grant (lowered with `asLevel` to test rules), token → its scope's level.
- Adding guests later means a new principal kind and an invitation flow; the rules language does not change.
