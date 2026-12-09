# Proposal

## Why

A pin keeps a review task at the top as work to come back to, but coming back to it means replying, and a pinned
task refuses replies until it is unpinned. Tasks that are still waiting or running can't be replied to at all: a
follow-up thought has to wait until the run ends, or the run has to be stopped first.

## What Changes

- A pinned task can be replied to. It stays pinned (and listed first) while the reply runs and afterwards; Edit,
  Discard, Mark as finished and Retry stay locked. Its row also offers Stop while it runs and cancelling its queued
  reply.
- A pending or running task can be replied to. The reply waits on the task ("Reply queued: …" on its row) and is sent
  as soon as the current or next run ends waiting for review or stopped with a recorded session: it then resumes
  that session like any reply. Stopping a running task with a waiting reply sends the reply right away.
- Still one reply at a time: a second reply while one is queued or waiting is refused with 409.
- A waiting reply can be cancelled from the row (`POST /api/tasks/:id/cancel-reply`), which leaves the task and its
  run alone.
- A task stores the waiting reply in a new optional field (older data folders load unchanged).

## Capabilities

### New Capabilities

### Modified Capabilities
- `task-review`: replying covers pending and running tasks (the reply waits for the run), one reply at a time covers
  the waiting reply, and cancelling a queued reply covers the waiting one.
- `task-queue`: a pinned task can be replied to; a pinned row offers Stop and cancelling its queued reply too.

## Impact

- `packages/shared`: optional `waitingReply` on `Task`.
- `packages/server`: `QueueService.reply` accepts pinned, pending and running tasks; run ends hand the waiting reply
  over; `cancelReply` + `POST /api/tasks/:id/cancel-reply`.
- `packages/web`: reply box on pinned, pending and running tasks (with a note that the reply waits for the run),
  "Reply queued" + cancel for a waiting reply, Stop / cancel on pinned rows.
