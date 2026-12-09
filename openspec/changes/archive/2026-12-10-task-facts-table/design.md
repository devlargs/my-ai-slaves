# Design

## Context

The facts line is `TaskMeta` (`packages/web/src/pages/queue/components/task-meta.tsx`): a wrapping flex `dl` of `Meta`
pairs (`meta.tsx`), each pair a flex row of a label and a value. Values use `truncate`, which cuts long text such as the id.
See proposal.md - Why.

## Goals / Non-Goals

**Goals:**
- One grid: every label sits in one shared left column, every value in the right column, rows aligned.
- Values wrap instead of truncating, and the layout holds at 320 px.

**Non-Goals:**
- Changing which facts appear, their order, or their text.
- Changing the header's title, status, buttons or waiting note.

## Decisions

- **CSS grid on the existing `dl`**, with two tracks: `max-content` for labels and `minmax(0, 1fr)` for values. The `minmax(0, …)`
  lets long values wrap inside the column instead of pushing it wider. Alternative considered: a real `<table>`. Rejected,
  because the facts are a definition list (label/value) and a grid keeps the existing semantics and styling.
- **`Meta` renders a `contents` wrapper around its `dt` and `dd`**, so each pair's two cells become direct grid items.
  Alternative: keep flex rows and fix a label width. Rejected, because the widths would then not line up across rows.
- **Values wrap with `break-words` (`overflow-wrap: anywhere`)**, so an unbroken id wraps too. `truncate` is removed from
  the value. Alternative: keep truncate with a `title` tooltip. Rejected: the user cannot read it without hovering.
- **Two columns at every width.** The labels are short, so the value column keeps enough room at 320 px. No `max-lg:` or
  `lg:` variant is needed.
- The `from` row keeps its link as its value.

## Risks / Trade-offs

- Wrapping makes the header taller when a repo list or the id is long. The header is not a scroll region on narrow windows,
  so this only pushes the tabs down. Accepted: the full text is more useful than a cut-off line.
- Visual check needed at 320, 375 and 1440 px in the real app before the push.
