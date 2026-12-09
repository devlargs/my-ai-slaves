# Proposal

## Why

The Queue list is grouped by status, so with many tasks it is hard to find the one you touched last. A sort by
date lets you see your most recent work first, and a one-click Clear gets the list back to the default view.

## What Changes

- A "Latest" toggle in the Queue's chip row lists every task by the last time you sent something on it (queued
  time or latest reply), newest first, instead of the status grouping.
- While Latest is on, the status chips are ignored: the list shows every status and the chip row shows All;
  picking a status chip turns Latest off. The search box still applies.
- A "Clear" button in the chip row, shown while a status chip other than All is picked or Latest is on, puts the list
  back to All in its default order.
- Dragging to reorder is off while Latest is on. Neither the sort nor the chip is remembered.

## Capabilities

### New Capabilities

### Modified Capabilities
- `task-queue`: the Queue page's chips gain a Latest sort and a Clear button; the status grouping and dragging
  give way while Latest is on.

## Impact

Web only: `packages/web/src/pages/queue` (status filter row, `use-queue-page`, `queue-page.utils`) and
`lib/queue-order.ts`, with tests in `packages/web/test`. No server, data or API change.
