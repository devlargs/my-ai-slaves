# Proposal: leave pinned tasks out of the Review filter

## Why

Pinned tasks are kept on purpose and have their own chip. Listed first under Review too, they push the tasks that
still need a review down and inflate the chip's count.

## What Changes

- The Queue page's Review chip lists and counts only needs-review tasks that aren't pinned.
- A pinned task keeps its review status and badge, and is still listed under All, Pinned and Latest. The other
  status chips are unchanged.

## Capabilities

### Modified Capabilities

- `task-queue`: "Status chips" (Review scenario); new "The Review chip leaves out pinned tasks".

## Impact

`packages/web` only: the pure filter in `lib/queue-order.ts`.
