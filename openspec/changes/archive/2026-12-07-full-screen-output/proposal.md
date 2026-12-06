# Proposal

## Why

A task's output (the agent's replies, tool calls and your messages) is shown in the detail pane next to the queue
list and composer, so long replies are read in a narrow column. The user wants one click to read them full screen.

## What Changes

- A "Full screen" button on the output panel's toolbar (next to "Full view" and "Raw output") opens the output so it
  fills the window, in the queue's task detail and in History.
- In full screen the output keeps streaming, and the "Full view" and "Raw output" switches still work.
- An "Exit full screen" button in the same place, or Esc, returns to the normal pane. Full screen isn't remembered:
  each task opens in the normal pane.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-run`: adds a requirement for viewing a task's output full screen.

## Impact

- `packages/web/src/components/live-output.tsx` (the output panel used by the task detail and History).
- No server, data or API changes.
