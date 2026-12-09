## 1. Task CLI process trees

- [x] 1.1 `providers/spawn.ts`: local runs on macOS/Linux spawn detached; `terminate()` signals the process group (fallback: the pid)
- [x] 1.2 `remote/machine.ts`: shared `remoteTreeKillScript(pid, sig)`; remote cancel signals the whole tree; `script-service.ts` uses the helper
- [x] 1.3 Test: cancelling a run whose CLI started a background child ends the child (posix)

## 2. Scripts

- [x] 2.1 `script-service.ts`: a local posix run stays running while its process group is alive after the package manager exits
- [x] 2.2 Test: a script that forks a long-lived child and exits shows running, and Stop ends the child

## 3. Shutdown

- [x] 3.1 `index.ts`: runs and scripts stop in parallel; early `disconnect` handling; SIGHUP/SIGBREAK; uncaughtException/unhandledRejection → logged shutdown
- [x] 3.2 Desktop `server-process.ts`: force-kill after 35 s; update force-exit 40 s (`updater/install.ts`), comments in `restart.ts`

## 4. Reachability cadence

- [x] 4.1 Pure `reachabilityDue` (`services/reachability-cadence.ts`) + tests
- [x] 4.2 `repo-service.ts checkAll` skips repos hidden here; reports whether any shown repo is unreachable
- [x] 4.3 `index.ts`: 60 s tick uses `reachabilityDue`; a window becoming active checks when the last check is over a minute old

## 5. Web

- [x] 5.1 Repos page refresh skips while the window isn't active
- [x] 5.2 Commit graph: `repo.changed` while inactive doesn't reload (the activation refresh catches up)

## 6. Verify

- [x] 6.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `openspec validate --all --strict`
- [x] 6.2 Scratch server: task + script running, quit, no leftover processes; check the Repos page and graph in the browser
