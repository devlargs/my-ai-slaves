# Proposal

## Why

The task Diff tab lists changed files by file name only, so two `spec.md` files look the same and you can't tell
which folders a task touched.

## What Changes

- The Diff tab's file list shows the files as a folder tree by default: folders can be collapsed, and a chain of
  folders that holds only one folder is shown as one row (`openspec/changes/x/specs`) so the narrow list stays readable.
- A Path / Tree toggle (the one the commit graph uses) switches to full paths, the folder part dimmed.
- Each file still shows its added/removed line counts; "All files (N)" and picking a file work as before.

## Capabilities

### New Capabilities

### Modified Capabilities
- `task-review`: new requirement "Diff file list shows folders" (tree by default, Path / Tree toggle).

## Impact

`packages/web` only: `components/diff-panel.tsx`, a pure folder-compacting helper next to `buildTree` in
`components/git-graph/view-state.ts` (with a test). No server, data or API change.
