# Proposal

## Why

On an ultrawide monitor (34", 3440 × 1440) the app wastes most of the screen: Settings, Repos, Prompts,
Account, Statistics and Running Scripts sit in a fixed ~900 px column with ~1100 px of empty space on each
side, the Repos grid stops at four tiles a row, and a task's live output hugs the left edge of a detail pane
that is over 2500 px wide.

## What Changes

- Single-column pages (Repos, Prompts, Settings, Account, Statistics, Running Scripts) widen their content
  column on wide windows (from 1536 px) and again on very wide windows (from 1920 px), staying centred.
- The Repos grid shows more tiles per row as the column widens (5 from 1536 px, 6 from 1920 px).
- A task's live output column (Queue and History detail, Full view off) widens on wide windows and is
  centred in the detail pane on very wide windows instead of sticking to its left edge.
- Nothing changes below 1536 px; narrow-window behaviour (`Narrow windows from 320px`) is untouched.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ui-shell`: adds requirements for the page column and task output on wide and ultrawide windows, next to "Narrow windows from 320px".

## Impact

- `packages/web`: the shared page column (used by the six single-column pages), the Repos grid columns,
  the live output column. CSS classes only; no server, data or API change. Same on macOS and Windows
  (layout depends on window width only).
