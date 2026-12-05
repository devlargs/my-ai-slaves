## Why

A task waiting for review has already run: its work is in the repo and the next step is to reply, mark it
finished or discard it. Taking it back to the composer from there is not something the row needs to offer.

## What Changes

- A queue row no longer offers Edit for a needs-review task. Pending, running and interrupted tasks with no replies
  keep it.
- The edit API is unchanged.

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-queue`: "Edit a task as a draft" no longer lists needs-review among the statuses whose row offers Edit.

## Impact

- `packages/web/src/pages/queue/queue-list.tsx` (the row's `editable` check).
