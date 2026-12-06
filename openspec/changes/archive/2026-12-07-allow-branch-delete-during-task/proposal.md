## Why

Deleting a local branch that isn't checked out doesn't touch the working tree, HEAD or the index a running task uses,
yet the graph refuses it with "A task is running in this repo" just like every other action. Cleaning up old branches
shouldn't have to wait for a task to finish.

## What Changes

- Deleting a local branch from the graph's branch menu is allowed while a task is running in the repository, as long
  as that branch isn't the checked-out one (that case is already refused for its own reason).
- Every other graph action (including deleting a branch on the remote) is still refused while a task runs there.

## Capabilities

### New Capabilities

### Modified Capabilities
- `commit-graph-actions`: the "Refused while a task runs there" requirement gains an exception for deleting a local
  branch that isn't checked out.

## Impact

- `packages/server/src/services/repo-actions.ts` (the busy check in `exclusive`), its tests.
