# Proposal

## Why

The queue, history and activity are shared only through the data folder's cloud drive (Google Drive). On
2026-12-09 the user worked on the PC (48 tasks waiting for review there), then woke the Mac, which had slept with
the app open. The Mac's server log, `cloud.json` and `queue.json` show the sequence:

- 05:32: the Mac wakes. Its Firestore stream has died (`ETIMEDOUT`), but the app still has the Mac as the last
  known active machine and keeps acting as one ("Offline keeps the last known state").
- 05:38: the GitHub issue watcher imports issue #208 as task 0713 and runs it. The Mac writes `queue.json` and the
  activity log from its own copy from the evening before (the new task got number 713, the Mac's old next number).
- 05:42: the lease is finally read. The PC had been active, so the Mac locks and the user takes over.

The Mac's write, built on its old copy, became the newest version of `queue.json` and the activity file in Google
Drive and replaced the PC's version on both computers. The PC's queue changes and its run activity since the Mac
went to sleep are gone from the folder. Two gaps in the app made this possible:

1. After a sleep, a machine starts work on a lease it has not confirmed.
2. Nothing checks, when a machine becomes active, that the folder already holds the other computer's latest queue.

## What Changes

- **Work waits for a confirmed lease.** While signed in, a machine starts nothing new (queued tasks, replies,
  fallbacks) and polls no GitHub issues until it has read the lease from the server since it started or since the
  computer woke up (at most about a minute when Firebase can't be reached). When the desktop app sees the computer
  wake, the server reconnects to Firebase at once. Edits stay allowed, as offline edits do today.
- **Queue writes counted per machine.** While signed in, each machine counts its writes of `queue.json` inside
  the file (an optional `writes` map) and reports its latest count to its Firestore machine document a few seconds
  after it writes, and at once when it gets locked.
- **Waiting for the queue to catch up.** When a machine becomes the active one and the folder's `queue.json` is
  missing writes another machine reported, it holds: nothing starts, changes get 423, and a full-window screen
  ("Waiting for your PC's queue") says the other computer's cloud drive has to finish uploading. The wait ends by
  itself when the file catches up, or straight away with Use this copy anyway.
- Nothing changes while signed out.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `active-machine`: "Offline keeps the last known state" changes: an active machine whose lease is not confirmed
  stays usable for edits but starts nothing until the lease is read. New requirements cover confirming the lease
  after a wake, counting and reporting queue writes, and waiting for the queue to catch up.
- `desktop-app`: the shell tells the server when the computer wakes from sleep.

## Impact

- `packages/shared`: optional `QueueFile.writes`; `CloudLock` gains optional `catchingUp`.
- `packages/server`: CloudSync tracks whether the lease is confirmed. A new `holdReason()` feeds the queue's
  machine lock and issue polling; `lockedReason()`, which feeds the 423 guard, also covers the catch-up wait.
  The queue store counts writes, there is a resume message handler on the IPC channel, and a new endpoint
  `POST /api/cloud/use-local-queue`.
- `packages/desktop`: `powerMonitor` `resume` sends `{ type: "resume" }` to the server process (macOS and Windows).
- `packages/web`: the active-machine overlay gets a catch-up state. The queue shows the waiting note it already
  shows for a hold.
- Recovering the lost PC data is a manual step (design.md, "Recovering this incident").
