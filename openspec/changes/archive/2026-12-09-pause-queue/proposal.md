# Proposal

## Why

There is no way to hold the whole queue for a while (stepping away, saving a subscription's limit, a repo you
are about to touch by hand) and pick it up again later. Today you have to stop each running task, and pending
tasks keep starting.

## What Changes

- The Queue panel header gets a **Pause queue** button. Clicking it pauses the queue: no task, reply or fallback
  starts, and every task running now is stopped and goes back to pending in its place, its output so far kept on
  screen. The button then reads **Resume queue**.
- Resume queue starts the queue again: the paused tasks run again (a reply resumes its session with the same
  reply; a first run starts over in a new session, as after "Update and restart"), then the rest in queue order.
- While paused, pending tasks wait with "Queue paused. Resume it to start tasks." You can still queue, edit,
  reply to, reorder and discard tasks.
- The pause is saved in `queue.json` (optional `paused` field), so it survives a restart, and every computer
  sharing the data folder pauses once it sees the change.
- `PUT /api/queue/pause` `{ paused }` pauses or resumes; `GET /api/queue/pause` reads it; the `queue.updated`
  message carries an optional `paused`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-run`: new "Pause the queue" requirement; "Waiting tasks say why" lists the paused queue.
- `task-queue`: new "Pause queue button" requirement.

## Impact

- `packages/shared` (queue schema, request schema, WS message), `packages/server` (QueueService scheduler,
  routes, hub), `packages/web` (Queue panel header, store).
