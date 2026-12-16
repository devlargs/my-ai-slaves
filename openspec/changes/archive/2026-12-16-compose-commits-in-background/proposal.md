# Proposal: compose commits in the background

## Why

"Compose commits with AI" in the commit graph's WIP panel queues a task, closes the graph and opens the task in the
Queue. Composing commits is a quick git chore on the graph the user is looking at: it should not take a place in the
queue or move the user away from the graph.

## What Changes

- Clicking "Compose commits with AI" runs the AI in the background, outside the queue: no task is created and the
  graph stays open.
- While it composes, the graph shows the working overlay "Composing commits with AI…" and every graph button (toolbar,
  refresh, menus, the WIP panel) is disabled until it ends; the graph is then read again.
- The server refuses every other graph action in that repo while it composes (409), and no queued task starts there
  until it ends. It is refused while a task runs in the repo, and a second compose in the same repo is refused.
- It runs on the repo's account chain (hidden, limited and logged-out subscriptions skipped; a usage limit or a
  refused login moves on to the next one), with the same message the task had, and nothing else added.
- Closing and reopening the graph while it composes shows the overlay again until it ends.
- A failure (no subscription available, the CLI failed) shows inline in the WIP panel.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `commit-graph-actions`: "Compose commits with AI" is also disabled while it composes; "Composing queues a task" is
  replaced by "Composing runs in the background", "Composing uses the repo's account chain" and "Graph locked while composing".

## Impact

- `packages/server/src/services/compose-commits.ts` (new), `repo-actions.ts` (compose lock), `http/routes.ts`
  (`POST`/`GET /api/repos/:id/git/compose`), `index.ts` (wiring, shutdown)
- `packages/shared` (`ComposeStatus` contract type)
- `packages/web/src/components/git-graph/` (`use-wip-actions.ts`, `use-wip-panel.ts`, `compose-commits.ts`, toolbar
  and title bar disabled while working), `lib/api.ts`
- Tests: `packages/server/test/compose-commits.test.ts`, `packages/web/test/` compose utils
