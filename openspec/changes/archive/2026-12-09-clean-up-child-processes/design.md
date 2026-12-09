# Design: clean up child processes and idle work

## Context

Audit results (December 2026):
- `providers/spawn.ts` starts CLIs without their own process group, so on macOS `terminate()` signals only
  the CLI's pid. Windows already ends the whole tree (`killWindowsTree`).
- A remote cancel runs `kill -SIG <pid>` on the CLI's pid only. `script-service.ts` already walks the
  remote tree with `pgrep -P`.
- `script-service.ts` marks a run done 2 s after the package manager exits even when its process group is
  still alive. `stop()` then returns early, because the run is no longer "running".
- Shutdown order (`index.ts`): runs are stopped and awaited first (up to 30 s), and only then the scripts.
  Meanwhile the desktop app SIGKILLs the server after 20 s.
- The IPC `disconnect` listener is attached only after startup. There are no SIGHUP, SIGBREAK, uncaughtException or
  unhandledRejection handlers.
- `setInterval(repos.checkAll, 60 s)` includes hidden repos. With `ControlPersist=60` it keeps the ssh master
  alive.

## Goals / Non-Goals

**Goals:**
- Nothing the app started outlives a Cancel, a Stop or quitting.
- No periodic ssh traffic while the app sits unused with every repo reachable.

**Non-Goals:**
- Killing what an agent started when its run **finishes normally**. That is today's behaviour, and the user may
  want that dev server.
- Windows Job Objects (a crash-proof tree kill there).
- Abandoned login ptys (already capped at 15 minutes).

## Decisions

1. **Process group for local CLI runs on macOS/Linux.**
   - `spawn(..., { detached: !remote && platform !== "win32" })`. `terminate()` signals `-pid`, falling back to
     the pid if the group is gone, the same pattern as scripts.
   - The CLIs run headless on pipes, so losing the controlling terminal doesn't matter.
   - Side effect: Ctrl+C in a `npm run dev` terminal no longer reaches the CLI directly. The server's SIGINT
     handler stops runs instead (it already did).
2. **Shared remote tree kill.** Move the `pgrep -P` walk from `script-service.ts` into `remote/machine.ts` as
   `remoteTreeKillScript(pid, sig)`. Both the remote cancel and the script stop use it (through `scriptOn`).
   The tree is collected before anything is signalled, so nothing gets reparented out of reach.
3. **A script stays running while its group lives.** In the 2 s exit fallback, a local posix run whose group
   is still alive (`process.kill(-pid, 0)` succeeds) is not finished.
   - The `close` event finishes the run when the last holder of its pipes exits. While it waits, Stop still
     signals the group.
   - A server that closed its pipes but stays in the group is not tracked. That is acceptable, to avoid
     signalling a reused pgid later.
4. **Shutdown stops runs and scripts in parallel:** `Promise.all([queue.shutdown(), scripts.stopAll()])`.
   The desktop backstop goes to 35 s, which covers a remote run (5 s pid wait + 15 s) and the queue's own 30 s deadline.
   The update force-exit goes to 40 s, so it stays above the backstop.
5. **Early lifecycle hooks.**
   - At the top of `index.ts`, when `process.send` exists, register a `disconnect` handler. Before
     `shutdown` is defined it just calls `process.exit(0)`: nothing has started yet, and the listen socket closes
     with the process. Once `shutdown` exists it uses that.
   - If the channel is already closed at that point (`!process.connected`), exit at once.
   - `SIGHUP` and `SIGBREAK` call `shutdown`.
   - `uncaughtException` and `unhandledRejection` log the error, then run `shutdown("crash")` and exit 1. A second
     error during shutdown exits immediately.
6. **Reachability cadence.**
   - A 60 s timer stays. Each tick runs `checkAll()` when `hub.isActive()`, or when any shown repo is
     unreachable, or when the last full check was 5 min ago or more.
   - `hub.onWindowActive(true)` triggers a check when the last one is over a minute old.
   - `checkAll` skips repos hidden on this computer (`hiddenHere`).
   - The decision lives in a pure `reachabilityDue({ now, last, active, anyUnreachable })`
     (`services/reachability-cadence.ts`) so it can be tested.
7. **Web:**
   - The Repos page's interval skips the tick when `!isWindowActive()`.
   - The graph's `repo.changed` handler skips the reload while inactive. Its existing `onWindowActive` refresh
     already reloads on activation.

## Risks / Trade-offs

- [The detached group no longer gets the terminal's SIGINT in dev] → the server's SIGINT and SIGHUP handlers stop
  runs instead.
- [Remote availability is detected up to 5 min late while in the background] → an unreachable repo keeps the
  1-minute cadence, so waiting tasks still start promptly.
- [Crash handler: shutdown may itself fail] → it is guarded by `shuttingDown`, and a second error exits at once.
