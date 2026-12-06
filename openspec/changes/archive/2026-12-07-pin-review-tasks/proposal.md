# Proposal

## Why

Some review tasks are worth keeping on the queue for a while (a reference answer, work to come back to). Today they
sit among the other review tasks and one stray click on Mark as finished or Discard takes them off the queue. The
user wants to pin such a task so it stays at the top and can't be changed until it is unpinned.

## What Changes

- A Pin button on a needs-review task's queue row (and in its task view) pins it; the same button unpins it. Only a
  needs-review task can be pinned.
- A pinned task is listed at the very top of the queue, above running tasks, with a pin mark.
- While pinned, the task can't be edited, discarded, marked as finished, retried or replied to: the page hides those
  actions and the server refuses them with 409 "This task is pinned. Unpin it first.". Its output, diff and history
  stay readable. Unpinning brings the actions back.
- The pin is stored on the task in the queue file as a new optional field (older data folders load unchanged).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-queue`: adds pinning a review task and what a pin locks; pinned tasks come first in the grouped view; row
  actions leave out what a pin locks.

## Impact

- `packages/shared`: optional `pinned` on `Task`, a `PinTaskRequest` body.
- `packages/server`: `QueueService.setPinned` + pin checks in finish, discard, edit, retry and reply;
  `POST /api/tasks/:id/pin`.
- `packages/web`: `byStatusGroup` puts pinned tasks first, Pin/Unpin on the row and in the task view, locked actions
  hidden (row, Diff tab buttons, reply box).
