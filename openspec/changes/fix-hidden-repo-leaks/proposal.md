# Proposal

## Why

Two places reveal a hidden repo, against `visibility` › "Hidden items are left out of every response" and "Taken
names do not reveal hidden items" (found by the OpenSpec audit, 2026-12-05).

## What Changes

- `POST /api/repos/:id/path` refuses a folder that a hidden repo uses with the same words as for an unknown repo,
  instead of `… is already registered as "<hidden name>"` (`packages/server/src/services/repo-service.ts`, `setPath`).
- History and usage leave out a cross-repo task when any of its repos is hidden, not only its main repo
  (`packages/server/src/services/visibility.ts`, `shownHistory` / `shownUsage`), matching `isShown` in queue-service.ts.
  Today such a task is listed in History and then answers 404 when opened.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: the specs already state the intended behaviour; this is a code-only bug fix.
