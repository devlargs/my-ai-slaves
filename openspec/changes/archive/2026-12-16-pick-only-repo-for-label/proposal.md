# Proposal: a label filter with one repo picks it

## Why

In the composer's repo picker, choosing a label chip clears the pick and shows only that label's repos. When the
label has just one repo (for example "next-rivalry"), the user still has to click that one repo to pick it.

## What Changes

- Choosing a label filter (or "All" / "No label") that leaves exactly one repo picks that repo. The list stays open,
  so the pick is visible.
- A filter with two or more repos (or none) still clears the pick, as before.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `task-queue`: "Repos the picker offers" picks the only repo a newly chosen label filter leaves.

## Impact

- `packages/web/src/components/repo-picker/` (`use-repo-picker.ts`, a pure helper in `repo-picker.utils.ts`)
- `packages/web/test/repo-picker-utils.test.ts`
