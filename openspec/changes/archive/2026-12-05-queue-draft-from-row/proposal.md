# Proposal

## Why

Queueing a draft takes two steps: click the draft to load it into the composer, then click Queue under it. When
the draft is already what you want to run, loading it is a wasted step.

## What Changes

- A draft's queue row gets a Queue button (a play icon). It queues the draft exactly as it was saved, as if it
  were loaded into the composer and Queue was clicked: the draft is replaced by a pending task at the back of the
  queue, with the same checks (no account chain, empty task, no subscription for a task with no repository) and
  the same issue source. The draft loaded in the composer has no such button (the composer's Queue sends its
  edits).
- The server gets `POST /api/tasks/:id/queue`, which does that for a draft and refuses a task that is not a draft
  with 409.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: new requirement "Queueing a draft from its row".

## Impact

- `packages/server`: `QueueService.queueDraft`, route in `routes.ts`, test in `queue-service.test.ts`.
- `packages/web`: `api.queueDraft`, Queue button on a draft's row in `queue-list.tsx`.
