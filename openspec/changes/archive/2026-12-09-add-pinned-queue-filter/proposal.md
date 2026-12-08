## Why

Pinned tasks are listed first, but once the queue is long there is no quick way to see only them.

## What Changes

- The Queue page's chips gain "Pinned" (right after All) with its count; picking it lists only pinned tasks, whatever their status.

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-queue`: the Status chips requirement gains a Pinned chip.

## Impact

- `packages/web/src/lib/queue-order.ts` (filter + counts), `packages/web/src/pages/queue-page.tsx` (chip). No server or data change.
