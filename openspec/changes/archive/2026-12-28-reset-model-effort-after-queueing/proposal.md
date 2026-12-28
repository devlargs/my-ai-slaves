## Why

A model or effort picked for one task stays picked for the next one, so a one-off choice silently applies to every
later task until it is set back by hand.

## What Changes

- After a task is queued (or saved as a draft), the composer's Model and Effort pickers go back to "Default model" and
  "Default effort", and the remembered pick is forgotten.
- A pick not submitted yet is still remembered across page switches and restarts, like the unsent message.
- The repo and account picks stay after queueing, and closing a loaded draft keeps the picks, as today.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: what the composer keeps after queueing.
- `task-modes`: how long the model and effort picks are remembered.

## Impact

Web composer only (`packages/web/src/pages/queue/composer`). No server, API or data change. Same on macOS and Windows.
