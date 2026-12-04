# Proposal

## Why

`github-issues` says Check for issues queues every open matching issue and a second click while one runs is refused
with a 4xx. The OpenSpec audit (2026-12-05) found:

- The issue list is read with `per_page=50&sort=created&direction=desc` and no paging
  (`packages/server/src/services/github-issues.ts`), so only the 50 newest open issues are ever seen.
- "Already checking this repo's issues." is thrown before the route's try, so the route answers 500.

## What Changes

- Manual checks follow the list's pages until every open matching issue is read (polling keeps its ETag on the first
  page and stays cheap).
- A check while one runs answers 409 with "Already checking this repo's issues."

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: code-only fixes to match `github-issues`.
