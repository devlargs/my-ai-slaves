# Design

## Context

- `queue.json` is shared only through the data folder's cloud drive (shared-data-folder). Cloud sync never
  uploads the queue (cloud-sync "What never syncs"). Firestore does hold one lease document and one document per
  machine, and every signed-in machine listens to both.
- `JsonStore` already notices an outside change to `queue.json` (folder watch, reads, window focus, and the
  0–120 s re-checks after a take-over) and calls `onExternalChange`.
- The queue scheduler and the 423 guard both ask `cloud.lockedReason()`. If the catch-up wait is folded into
  that one method, both hold without code of their own.
- `holdReason` today is `lockedReason()` for both the queue and the 423 guard. The issue watcher uses
  `isLocked()`. `CloudSync.online` comes from Firestore snapshot metadata, and a stream that died during sleep is
  noticed only after a TCP timeout or the next forced reconnect. `reconnectNow()` skips while `online` is true,
  which is exactly the stale case.
- The desktop shell already talks to the server process over IPC (`process.send` for notifications, and
  `process.on("message")` in the server's index.ts).
- From the incident's Drive logs (`~/Library/Application Support/Google/DriveFS/Logs/drive_fs_8.txt`):
  `queue.json` uploads failed with `UNAVAILABLE_WHILE_OFFLINE` from 2026-12-07T00:00Z. At 18:17Z the user's
  "move to Lost & Found" reverted it to cloud revision `0B9qhp…` (10,444 bytes, the Mac's own older upload).
  That was an earlier, separate event. The loss itself happened on 2026-12-09 (proposal.md, Why). The server log
  shows the Firestore stream timing out at 21:32:03Z, the issue import at 21:38:19Z (task 0713, numbered from the
  Mac's old copy), and `cloud.json` records the Mac's take-over at 21:42:03Z.

## Goals / Non-Goals

**Goals:**
- Notice that the folder is missing another computer's queue writes at the moment a machine becomes active, and
  hold before anything is built on the stale copy.
- No extra Firestore traffic while idle. At most one machine-document write per burst of queue writes.

**Non-Goals:**
- Merging two diverged queues, or fixing the cloud drive. The app only tells the user and waits.
- Guarding activity or attachment files. Their history follows the queue's tasks, and the queue is what
  diverges harmfully.
- Machines that cannot reach Firebase. They cannot report, so they can never cause a wait.

## Decisions

0. **An unconfirmed lease holds automatic work, not edits.** A flag `leaseConfirmed` is false at start and on
   resume. It becomes true when the listener's `ready` resolves or `onState({ online: true })` arrives after a
   reconnect, and also on a non-offline error, so a broken setup never freezes the queue. `holdReason()` returns,
   in order, the lock reason, the catch-up reason, or "Checking which computer is active…" while unconfirmed.
   The queue (`useMachineLock`) and the issue watcher (`pauseWhile`) use it. Edits still pass the 423 guard while
   only unconfirmed, which keeps the offline-edit behaviour.
   - *Alternative*: lock everything while unconfirmed. Rejected because offline edits are a spec'd feature, and
     the damage comes from automatic work starting on its own.
   - *Alternative*: detect sleep from a wall-clock vs monotonic clock drift. Rejected because Windows' monotonic
     clock keeps counting through sleep, and checking it would need a timer. Electron's `powerMonitor` `resume`
     fires on both platforms. With `npm start` (no shell), the existing window-focus `reconnectNow()` is the
     fallback. It changes to also run when `online` is true but the lease is unconfirmed.

1. **A per-machine count map in `queue.json` (`writes: { [machineId]: n }`), not a single revision number or
   a hash.** Two diverged copies can reach the same single counter value with different content. With a count
   per machine, "does this folder include the PC's last write" becomes a simple `>=` check. The field is optional
   with no zod default (data-storage rule), and older builds carry it through unchanged.
   - *Alternative*: compare a content hash. Rejected because any later write on either side changes the hash,
     so it cannot say who is behind.
2. **The count is raised inside the queue store's write**, through a JsonStore `beforeWrite` hook used only by
   `queue.json`, so every write path counts without QueueService changes. The id comes from CloudSync
   (`queueMachineId()`: the machine id while signed in, else null). The new value is
   `max(file[me], lastReported, lastWritten) + 1`, so a file reverted by the drive never makes the count go
   backwards.
3. **Reported through the machine document (`queueWrites`), debounced about 3 s, flushed at once on getting
   locked.** The lease document is left alone, because it is written in a transaction only by the holder.
   A machine that gets locked usually just stopped working, so flushing then means its final count is in
   Firestore before the other machine takes over (if Firebase is reachable).
4. **The decision runs on becoming active**: in `leaseUpdated()`/`checkLock()` when the state goes from locked
   or unknown to holder, and after the first lease read on connect. It sets `catchingUp = { machineId, name }`
   for the first behind machine. It is re-checked when the queue store reports an outside change (a new
   CloudSync method `queueChanged()`, wired from `stores.onQueueChangedElsewhere`) and when machine documents
   change. It never starts from those triggers.
5. **Folded into `lockedReason()`**, which returns the catch-up message while waiting. `isLocked()` is unchanged,
   so pushes, notifications and `lockedAt` still mean "another machine holds the lease". `CloudLock` gets
   `catchingUp?: { name: string }` and stays `locked: false`. `issues.pauseWhile` switches to
   `() => cloud.lockedReason() !== null`.
6. **`POST /api/cloud/use-local-queue`** clears the wait. It sits under `/api/cloud/`, so the 423 guard already
   lets it through. Signed out or not waiting, it changes nothing.
7. **UI**: the existing `ActiveMachineLock` component renders a second state, using the same overlay frame and
   one `signal` button. No toast, no banner.

8. **Only machines that share the folder count.** Cloud sync also supports each computer keeping its own data
   folder. There, the other machine's writes never reach this folder, and waiting for them would block every
   take-over. A machine counts as sharing this folder once its id is in the folder's `writes` map, because it
   has written this very file.
9. **The hold has a time limit (`CONFIRM_WAIT_MS`, 60 s).** If Firebase is blocked while the CLIs still work, the
   queue must not stop for good (cloud-sync "Sync errors never block the app"). After the limit, the last known
   state counts, which is today's behaviour. A lease read that failed because Firebase was unreachable is retried
   when Firebase is back and when the window comes to the front. `readLease()` uses `getDocFromServer`, so a
   cached lease never confirms anything.

## Risks / Trade-offs

- [The other machine's Firebase write is still queued offline when this one takes over] → it cannot be caught,
  which is the same as today. The take-over re-checks still pick up a late file.
- [The first take-over after updating] → a machine has a count in the folder only after it has written the queue
  with this build, so that first take-over cannot detect missing writes yet.
- [A false wait if the other machine reported a count and its write then failed to land on disk there] → Use
  this copy anyway gets the user out in one click.
- [A count bump on every queue write makes the file differ on every write] → the file already changes on every
  write. Nothing is written without a real change.
- [Two machines both active while offline] → the lease rules are unchanged. This only adds a check at hand-over.

## Recovering this incident (not code)

Google Drive keeps earlier versions of a file for 30 days. In drive.google.com, under `My Drive/@work/my-ai-slaves/.data`,
`queue.json` → File information → Manage versions has the PC's last upload from before 05:38 on 2026-12-09.
Download it, along with the matching version of `activity/0005_activity.jsonl` (and any `0006_…` the PC may have
started, which may be in Drive's Trash). Then merge the two: join the task lists by id, move the Mac's 0713–0715
to new numbers above the PC's next number if any number is taken twice, and append the PC's activity lines that
are missing. Quit the app while doing it. The Drive connector here cannot open files made by Drive for Desktop,
so the download is a manual step.
