# Proposal

## Why

Settings page issues found while writing the baseline specs:

- The avatars help text says Gravatar is asked first; the server asks GitHub first (`security` › avatar lookup order).
- `packages/web/src/pages/settings-page.tsx` holds a literal NUL byte in the `SAME_HOST` sentinel, so grep treats the
  file as binary and editing tools refuse it.

## What Changes

- Help text: GitHub profile picture first, then Gravatar, else initials.
- Write the sentinel as `"\u0000same"` (same value, no raw NUL in the file).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: code-only fixes.
