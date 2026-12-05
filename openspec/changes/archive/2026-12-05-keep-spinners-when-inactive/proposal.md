# Proposal

## Why

When the user switches to another app to check something while a task runs, the running spinners (a tool
call's spinner, the "working" spinner, a repo script's spinner) freeze, so the app looks stuck when they come
back or glance at it beside the other app. The user wants spinners to keep spinning in the background.

## What Changes

- Running spinners keep spinning while the window is not active (another app in front).
- Pulsing dots and the streaming caret still stand still while the window is not active.
- Still no looping animation while nothing runs.

## Capabilities

### New Capabilities

### Modified Capabilities
- `ui-shell`: "No looping animation while idle or inactive" no longer stops running spinners while the window is not active.

## Impact

- `packages/web`: the spinners in live output, the repo-scripts card and the Running Scripts page drop the
  pause-while-inactive marker; the CSS comment and CLAUDE.md's performance note follow.
- Background cost: a spinning icon keeps the compositor drawing while a task runs in the background; the browser
  and Electron still stop drawing it while the window is minimized or hidden.
