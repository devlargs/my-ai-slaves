# Proposal

## Why

The user queues several tasks and works elsewhere meanwhile. The existing notifications are silent and come once per
task, so nothing tells them that the whole queue is done.

## What Changes

- A short, soft chime plays when a task finishes or fails and no pending or running task is left in the queue.
- It plays whether or not the app's window is in front, and does not need notification permission.
- Nothing plays when the user empties the queue by hand (cancel, discard, pause).
- Out of scope: a sound per task, a choice of sounds, a volume or on/off setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-shell`: adds the sound for a finished queue, next to its task notifications.

## Impact

- `packages/web/src/lib`: a new module that makes the sound, called where the page handles the server's notifications.
- `packages/server`: the notification that a run ended is sent just after the queue update instead of just before.
- No data file, API or dependency change. System notifications stay silent.
