## Context

Drafts are tasks with status `draft` in the queue file. Every build reads that status; an unknown one would stop an
older build from loading the file.

## Goals / Non-Goals

**Goals:** move a draft to its repo's backlog and back without losing anything it was saved with.

**Non-Goals:** writing a backlog item directly on the Repos page, ordering the backlog, editing an item in place.

## Decisions

- **A flag, not a status or a file.** `backlog: true` (optional, absent = not in the backlog) on a draft, as `pinned`
  does. Status stays `draft`, so "never runs", attachment cleanup, visibility and cloud handling apply unchanged and
  older builds still load the file. A `backlog` status would break older builds; a separate file would need its own
  sync, visibility and attachment rules.
- **The page does the split.** The server keeps sending every task; the Queue page leaves backlog items out of its list
  and counts, and the Backlogs tab shows them from the same live list, so nothing new is fetched or polled.
- **Listed under the main repo only**, so an item never shows twice. A draft with no repository has no page to be on,
  so it can't be added.
- **Not offered on the draft loaded in the composer**, as with the row's Queue button: unsaved edits would be lost.
- **The tab stays usable while the repo is unreachable**: moving a draft doesn't touch the repo.

## Risks / Trade-offs

- Five tabs don't fit at 320 px → the tab row scrolls sideways on narrow screens.
- Dragging the queue into a new order sends only the listed tasks → the page keeps the unlisted ones, so the backlog
  doesn't blink out until the server answers.
