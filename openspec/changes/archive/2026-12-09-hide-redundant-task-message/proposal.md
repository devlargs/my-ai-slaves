# Proposal

## Why

Once a task has run, the queue's task view shows its message twice: in the "received" line's "View exact text" at the
top, and again in the collapsible "Task message" panel under the tabs. The second copy takes room from the Live output
and adds nothing.

## What Changes

- The queue's task view shows the collapsible task message only while the task has no logged first run (the "received"
  line then reads "Not run yet", so the message is shown nowhere else).
- Once it has run, the panel goes away; the task's files, which the panel listed, show under the "received" line instead.
- The History page's read-only task view is unchanged: it has no "received" line, so its task message stays.

## Capabilities

### New Capabilities

### Modified Capabilities
- `task-review`: the Task view requirement shows the collapsible task message only before the first run and lists the
  task's files with what the CLI received once it has run.

## Impact

- `packages/web/src/pages/queue/task-detail.tsx` (task view, received box).
- A small pure helper in `packages/web/src/lib` with a Vitest test.
