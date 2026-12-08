# Tasks

## 1. Shared contract

- [x] 1.1 Add optional `writes: z.record(z.string(), z.int().min(0)).optional()` to `QueueFile` (no default); add `catchingUp?: { machineId: string; name: string }` to `CloudLock` and `api.cloudUseLocalQueue()` in the web api. Verify: `npm run typecheck`; the pre-sync fixtures test still parses.

## 2. Confirmed lease before automatic work

- [x] 2.1 CloudSync `leaseConfirmed` (false at start and on `resumed()`, true on `ready`, on online after a reconnect, or on a non-offline error) and `holdReason()`. `index.ts` wires `queue.useMachineLock(() => cloud.holdReason())` and `issues.pauseWhile(() => cloud.holdReason() !== null)`. `reconnectNow` also runs while online but unconfirmed. Verify: active-machine tests where a start with a saved login and a not-yet-ready memory-cloud starts no task and polls nothing, edits succeed, and after ready as holder the task starts.
- [x] 2.2 Server IPC `{ type: "resume" }` calls `cloud.resumed()`, and the desktop `powerMonitor.on("resume")` sends it. Verify: a test that after `resumed()` with a lease changed meanwhile nothing starts and the machine ends locked; a desktop unit test of the message.

## 3. Counting queue writes

- [x] 3.1 JsonStore option `beforeWrite?(next: T): T` applied in `update()` before validation; the queue store uses it to bump `writes[machineId]` via a provider set by CloudSync (null = signed out: untouched). Verify: data-stores test, where a write with an id bumps the count and a write without one adds no field.
- [x] 3.2 CloudSync keeps the highest own count (file, reported, written), reports `queueWrites` to `machines/{id}` debounced about 3 s after a queue write and at once on getting locked, and only when it changed. Verify: cloud-sync test with memory-cloud, where three writes give one report and getting locked flushes it.

## 4. Catch-up wait

- [x] 4.1 On becoming active (claim won, sign-in, connect as holder), compare other machines' `queueWrites` with the folder's `writes`. If behind, set `catchingUp`, which `lockedReason()` returns as the catch-up message, and include it in `lockStatus()`. Verify: active-machine test where a take over with a stale folder answers 423 for `POST /api/tasks` and starts no pending task.
- [x] 4.2 `queueChanged()` (wired from `stores.onQueueChangedElsewhere`) and machine document changes re-check, and clear the wait once caught up; signing out or getting locked clears it. Verify: test where writing a caught-up `queue.json` into the folder ends the wait and the queue ticks.
- [x] 4.3 `POST /api/cloud/use-local-queue` clears the wait. A normal hand-over and a write after the take over never wait. Verify: tests for each scenario in the delta spec.

## 5. Page

- [x] 5.1 `ActiveMachineLock` renders the catch-up overlay ("Waiting for your PC's queue", explanation, Use this copy anyway as the `signal` button, warning line), works from 320px, and has no looping animation. Verify: run the app on scratch data with a fake stale state and look at the overlay at 320px and on desktop width.

## 6. Checks

- [x] 6.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` all pass; `openspec validate --all --strict` passes.

## Workflow follow-up

- Archive the change (`openspec archive guard-stale-shared-queue`), then commit code, archive and specs in one Conventional Commit and push to main.
