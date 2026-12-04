# Proposal

## Why

The OpenSpec audit (2026-12-05) found the graph's Undo doesn't do what `commit-graph-actions` states:

- **Undo of a created branch**: after a commit on the new branch, `sync()` rebuilds the undo steps from HEAD's reflog
  and drops the "branch" step, so the second Undo checks out the previous branch instead of refusing, and `feat/a` stays.
  When the branch step does run and refuses, it has already checked out the old branch (`repo-actions.ts` ~218-221).
- **Undo of a Reset** uses `reset --keep`, which likely aborts after a soft or mixed reset because the moved commits'
  changes are local changes in the same files (not yet reproduced).
- The Repos page's graph button tooltip says "Commit graph (all branches, read-only)", but the graph changes the repo.

## What Changes

- Undo of a created branch refuses without moving HEAD, and keeps working after commits on that branch.
- Undo of a soft / mixed / hard Reset brings the commits back (reproduce first; fix only what fails).
- The tooltip drops "read-only".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: code-only fixes to match `commit-graph-actions`.
