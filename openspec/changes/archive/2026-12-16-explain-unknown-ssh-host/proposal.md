## Why

A repo added on the Mac keeps the Mac's ssh alias (`dev`). On a PC whose `~/.ssh/config` calls the same server
something else, the repo shows "Unable to load … (ssh: Could not resolve hostname dev: No such host is known.)",
which reads like the server is down, while the same server works under the PC's own name (often as a second,
identically named repo). The real cause, an unmapped host name, and its fix on Settings aren't mentioned.

## What Changes

- When a remote repo can't be reached because ssh can't resolve its host name, the name has no mapping on this
  computer and isn't a host in this computer's `~/.ssh/config`, the unreachable reason says so and points to
  Settings → SSH hosts, instead of the raw ssh error.

## Capabilities

### New Capabilities

### Modified Capabilities
- `remote-repos`: unreachable reason for a host name this computer doesn't know.

## Impact

- `packages/server/src/services/repo-service.ts` (availability check), `src/remote/machine.ts`.
