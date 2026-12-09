# Proposal

## Why

An agent's reply is markdown, and a table in it (as in a background task's summary) is drawn as a four- or five-column
grid that only scrolls sideways. On a phone-width window the columns are cut off and the reader has to pan a small
box to read one row, which is not mobile responsive.

## What Changes

- Below 768 px, a markdown table in an agent reply stacks: each row becomes its own block, and each cell shows its
  column heading above its value, so no cell is cut off and nothing scrolls sideways.
- From 768 px up, tables keep their grid layout as today.
- The same rule applies everywhere a reply is shown (queue, history, background tasks).

## Capabilities

### New Capabilities

### Modified Capabilities
- `ui-shell`: a new requirement, "Reply tables stack on narrow windows". The existing "nothing scrolls sideways" rule
  already covers reply tables (they are not on its list of wide data), so the code is brought into line and the
  stacking rule is made explicit.

## Impact

Web only: `packages/web/src/components/markdown.tsx` (table, row and cell rendering) and a pure helper for the
column headings in `packages/web/src/components/markdown-table.utils.ts`, with tests in `packages/web/test`. No server,
data or API change. The background task dialog is unchanged.
