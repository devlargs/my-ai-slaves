# Proposal: a task's diff shows only what its own prompts changed

## Why

The Diff tab compares the checkout as it is now with the commit the task started on. So it also lists edits that were
already uncommitted when the task started, the work of tasks that ran in the repo later, your own later edits and
commits that were pulled in. A task that changed three files can show 37.

## What Changes

- Each run records what changed in the main repo between its start and its end, and the Diff tab shows that. Changes
  from before, after or between the runs are left out, and so are older commits a run only pulled in.
- When several of a task's prompts (the message, its replies) ran, a picker shows one prompt's changes at a time,
  opening on the latest one that changed something.
- The recorded diff is saved in the data folder, so it stays the same after commits, branch switches and in History.
- Tasks that ran before this version keep today's diff.

## Capabilities

### Modified Capabilities

- `task-review`: the diff of a task, its size limits, errors and view.
- `task-history`: "Diff of an ended task".
- `task-run`: new "Each run's changes recorded".
- `repo-safety`: "Only read-only git on a task" (a run's snapshot is written outside the repo).
- `data-storage`: `diffs/<task>.json`.

## Impact

`packages/server` (new `services/run-changes.ts`, `QueueService`, data stores, the diff route), `packages/shared`
(the diffs file, optional `DiffResponse` fields), `packages/web` (diff panel).

## Limits

Edits you make by hand in the same checkout while a run is going can't be told apart from the run's own.
