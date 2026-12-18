# Proposal: ask before a run goes on past 20 minutes

## Why

A run can sit for a long time doing nothing useful (waiting on a background task, a stuck tool, a CLI that went
quiet) while every task behind it waits. Nothing tells you, and the only way out is Stop, which ends the task as
interrupted. You want the app to ask after 20 minutes whether to keep the run going or set it aside so the next
task in the queue can start.

## What Changes

- Once a run has gone 20 minutes, the task asks: keep it running, or pause it and let the next task start. The
  question shows in the task's view and as a desktop notification ("Task still running").
- **Keep running**: the run goes on and the question comes back after another 20 minutes.
- **Pause and run next**: the run is stopped the way a paused queue stops it (output kept, back to pending in
  its place), but only this task is paused: it waits with "Paused by you. Resume it to run it again." while the
  rest of the queue goes on.
- A paused task offers **Resume** (task view and queue row): it runs again as a task the queue pause stopped
  (a reply resumes its session with the same reply; a first run starts over).
- Nothing is decided for you: with no answer the run just goes on.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-run`: new "Long-run check", "Pause one task" and "Resume a paused task" requirements; "Waiting tasks say
  why" names a task you paused.
- `task-queue`: new "Long-run question in the task view"; "Row actions by status" adds Resume for a paused task.

## Impact

- `packages/shared`: optional `askContinue` and `paused` fields on a queued task (no defaults), `PauseTaskRequest`.
- `packages/server`: QueueService timer per run, `keepRunning` / `setTaskPaused`, scheduler skips paused tasks;
  routes `POST /api/tasks/:id/keep-running` and `POST /api/tasks/:id/pause`.
- `packages/web`: the question panel in the task view, Resume in the task view and the queue row.
