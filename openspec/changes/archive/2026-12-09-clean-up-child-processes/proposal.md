# Proposal: clean up child processes and idle work

## Why

An audit of what the app starts found that it can leave processes behind: on macOS, cancelling a task stops
only the CLI and not what the agent started (a dev server, a `&` job); quitting can force-kill the server
before it has stopped the repo scripts; a script whose own process exited keeps its dev server running with
no way to stop it; and a server whose desktop app dies during startup, crashes or loses its terminal skips
its cleanup. Those leftovers hold ports ("port in use" the next time) and keep using the machine. Separately,
the app keeps checking remote repos over ssh every minute while nobody is using it, which also keeps the
shared ssh connection open for good, and two pages keep refreshing in a background window.

## What Changes

- Cancel (and quitting) on macOS ends the CLI **and everything it started**; on an SSH host the whole
  process tree under the CLI is signalled, not just the CLI.
- Stopping a script ends a dev server it started even after the script's own process has exited; such a run
  shows as running until everything it started has ended.
- Quitting stops running tasks and scripts at the same time, and the desktop app waits up to 35 seconds
  (was 20) before force-killing the server; the update restart's force-exit moves from 25 to 40 seconds.
- The server stops (with its usual cleanup) when the desktop app goes away even while it is still starting,
  when its terminal closes, and when it hits an unexpected error.
- Reachability: hidden repos aren't checked; the check runs every minute while a window of the app is active
  or a repo is unreachable, and every 5 minutes otherwise.
- The Repos page's periodic refresh and the commit graph's re-read on outside changes wait while the window
  isn't active, catching up as soon as it is.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-run`: Cancel ends what the CLI started; the server's cleanup also runs on terminal close and crashes.
- `remote-repos`: a cancelled remote run signals the CLI's whole process tree on the server.
- `repo-scripts`: Stop reaches what a script started after the script's own process exited.
- `desktop-app`: 35-second force-kill; the server stops if the app goes away during its startup; tasks and
  scripts are stopped together.
- `desktop-updater`: the update restart's force-exit moves to 40 seconds.
- `repo-management`: reachability cadence (active / unreachable / otherwise) and hidden repos skipped.
- `ui-shell`: the Repos page's periodic refresh runs only while the window is active.
- `commit-graph`: the automatic re-read waits until the window is active.

## Impact

- server: `providers/spawn.ts`, `remote/machine.ts`, `services/script-service.ts`, `services/repo-service.ts`,
  `index.ts`
- desktop: `src/main/services/server-process.ts`, `src/main/services/updater/install.ts`, `updater/restart.ts`
- web: `pages/repos/use-repos-page.ts`, `components/git-graph/use-graph-data.ts`
- No data file, REST or WS contract changes. Windows keeps its existing whole-tree kill.
