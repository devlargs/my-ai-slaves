# Design

## Context

Queue tasks live in `queue.json` (`Task` zod schema in `packages/shared`). Row actions are in
`pages/queue/queue-list.tsx`; the task view's reply box is in `task-detail.tsx` and the Mark as finished / Discard
buttons for review tasks in `components/diff-panel.tsx`. The grouped view is the pure `byStatusGroup` in
`lib/queue-order.ts`.

## Goals / Non-Goals

**Goals:** a pin that survives restarts and cloud sync, enforced on the server, not only hidden in the page.

**Non-Goals:** a "Pinned" status chip, pinning statuses other than needs-review, pinning from History, logging pins
in the activity log.

## Decisions

- **Optional `pinned?: boolean` on `Task`, no zod default** (repo rule: a default would be written into every file).
  Unpinning deletes the field instead of writing `false`, so unpinned tasks look exactly as before.
- **A separate `pinned` flag, not a new status**: the task is still needs-review for everything else (Diff tab,
  counts, review chip), and older builds sharing the folder still read it.
- **One endpoint `POST /api/tasks/:id/pin` `{ pinned }`** rather than pin/unpin pair; validated by a shared zod body.
- **Server checks** live inside the queue update callbacks where one exists (retry, reply, finish) so a race with
  pinning can't slip past; discard and edit check the task they read first (both are refused before any change).
- **View order**: `byStatusGroup` ranks pinned tasks above running; stored order untouched, so the scheduler and
  drag-reorder (pending only) are unaffected.
- **Icons**: lucide `PinIcon` / `PinOffIcon`, ghost `icon-sm` buttons like the other row actions; a small pin mark
  next to the status badge on pinned rows.

## Risks / Trade-offs

- [An older build sharing the data folder ignores the pin and allows Discard there] → acceptable; it keeps the field
  (unknown fields are carried) and the pin is back when the newer build reads the file.
