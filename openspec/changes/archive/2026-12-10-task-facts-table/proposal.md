# Proposal

## Why

The facts under an open task's title (repo, account, model, where it started, its id) are drawn as one wrapped line of
"label value" pairs. Long values such as the id are cut off with an ellipsis, and the pairs run together, so the line is hard
to scan. The user expected these facts to already be laid out as a table.

## What Changes

- The facts under a task's title SHALL be a two-column table: each fact is one row, its label in a narrow left column and its
  value in the right column.
- A value SHALL wrap onto more lines instead of being cut off with an ellipsis, so the full id and repo names stay readable.
- Rows stay two columns on narrow windows too, so nothing needs sideways scrolling.
- Which facts appear and when they appear does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: the open task view's facts (under the title) become a label/value table whose values wrap rather than truncate.

## Impact

- `packages/web/src/pages/queue/components/task-meta.tsx` and its `meta.tsx` pair component (used only there). Any pure helper
  extracted for the rows gets a web test.
- No server, data, or API changes. No new fields.
- Works the same on macOS and Windows; checked from 320 px wide.
