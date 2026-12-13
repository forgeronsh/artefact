# DEC-0012: The open renderer reports the artefact's health to agents

Status: proposed (December 13, 2026); amended by [DEC-0013](DEC-0013-change-history-not-versions.md): records are per change, not per version

## Context

An agent that builds an artefact cannot see it. On Claude, the Data type solves this by having the open page write three documents the agent reads after each write: `check` (checking, passed, failed with what threw and where), `runs` (each query's status, values that disagree with their data) and `page` (what the page shows, as HTML). Our `artefact_preview` returns a screenshot, which costs a browser render and still hides console errors and failed loads. See [claude-artifacts-method.md](../claude-artifacts-method.md).

## Options

| Option | For | Against |
| --- | --- | --- |
| A. Screenshot only (Browser Rendering) | Works for any page, no runtime code | Slow, costs, no errors, no data checks, needs a render per check |
| B. Health channel from the runtime: the in-page runtime posts uncaught errors, rejected capability calls, failed loads and a bounded text snapshot of the rendered DOM to the `ArtefactStore`, per change (the state it was served) and per viewer | Cheap, immediate, says what threw and where, works while the owner has the page open | Only when someone has the page open; a page can lie about itself |
| C. B plus a headless open after a change when nobody has it open | Always an answer after a change | Browser Rendering cost and limits (**UNVERIFIED** quotas) |

## Decision

C, with B as the main path. There are no versions ([DEC-0013](DEC-0013-change-history-not-versions.md)): the runtime posts a health record for the change its page was served from (the latest state when it loaded): `checking`, `passed`, `failed` with entries `{kind, message, where}`, and a text snapshot capped at 32 KB. `files_write` and `artefact_preview` return the latest record for the live head, and open a headless view only when no record for that change exists after a few seconds. Health records are data written by page code, so agents treat them as data, never instructions.

## Consequences

- The runtime gains an error hook and a snapshot function; kinds' viewers use the same channel.
- The hub shows the record on the artefact's Overview and in agent sessions.
- Records are keyed by change id; the store keeps the latest record per viewer for the last 50 changes and drops older ones (they describe states no one runs any more). The hub can show, next to a history entry, whether the state it produced passed.
