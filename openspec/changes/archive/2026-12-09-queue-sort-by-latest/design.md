# Design

## Context

The Queue list is computed in the browser (`shownQueue`: status filter + search, then `byStatusGroup`). The chip row
is `StatusFilter`; its state lives in `use-queue-page` and is not remembered.

## Goals / Non-Goals

**Goals:** a view-only date sort and a reset, no server change.

**Non-Goals:** sorting by other keys, ascending order, remembering the sort, changing the row's shown time.

## Decisions

- **Sort key = last thing you sent**: `max(createdAt, last reply's at)`. `updatedAt` was considered but it moves on
  every server-side change (a run finishing, a fallback), which is not "the last thing I did". Timestamps are ISO
  strings, so they compare as strings; `Array.prototype.sort` is stable, so ties keep queue order.
- **One view mode, not two filters**: Latest and the status chip are mutually exclusive in `use-queue-page`
  (turning Latest on sets the chip to All; picking a chip turns Latest off), so the chips never show a pick that
  isn't applied.
- **Pure helpers**: `byLatest` in `lib/queue-order.ts` beside `byStatusGroup`; `shownQueue` takes the sort flag.
  Both are unit-tested without a DOM.
- **UI**: Latest is a chip with a clock icon at the end of the row (same chip styling, `aria-pressed`); Clear is a
  small ghost text button shown only when something isn't default. Both keep `whitespace-nowrap` and wrap with the
  row at 320px.

## Risks / Trade-offs

- [A reply queued but not yet sent has no timestamp] → it doesn't move the task until it is sent; acceptable.
