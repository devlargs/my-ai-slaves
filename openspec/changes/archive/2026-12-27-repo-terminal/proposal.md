# Proposal: a terminal per repo

## Why

To run any command in a repo that isn't a package.json script (`git status`, `npx …`, `make`, a one-off install) you
have to open VS Code or another terminal and go to the repo's folder first.

## What Changes

- Each repo gets a terminal in the app: a Terminal button beside the commit graph button on its card and tile opens a
  dialog with a real shell, already in the repo's folder, on this computer or on the repo's SSH host.
- It is interactive (prompts, colours, Ctrl+C, tab completion, full-screen programs). Closing the dialog leaves it
  running; opening it again shows its output so far. End stops it and what runs in it.
- One terminal per repo. It ends with the app and with its repo, and follows the same rules as repo scripts for hidden
  repos and for a computer that isn't the active one.

Out of scope: several terminals per repo, keeping terminals across restarts, choosing the shell.

## Capabilities

### New Capabilities

- `repo-terminal`: the per-repo terminal.

### Modified Capabilities

None. `repo-scripts` and the Running Scripts page are unchanged; the terminal isn't listed there.

## Impact

`packages/shared` (request bodies, WebSocket messages), `packages/server` (a terminal service on node-pty, which the
app already ships for logins; routes; the WebSocket hub), `packages/web` (terminal dialog; new dependencies
`@xterm/xterm`, `@xterm/addon-fit`, `@xterm/addon-web-links`, loaded only when a terminal opens).
