# Design

## Context

Six pages repeat the same wrapper (`mx-auto max-w-4xl …`); the Repos grid uses `lg:grid-cols-4`; the live
output wraps its rows in `max-w-3xl` (left aligned) unless Full view is on. Tailwind 4 breakpoints: `2xl` =
1536 px; arbitrary `min-[1920px]:` covers very wide windows.

## Goals / Non-Goals

**Goals:** use the space on 1536 px+ windows, keep text line length readable, no change below 1536 px.

**Non-Goals:** scaling the type, multi-column page layouts, resizing the History list (fixed width is
enough for its rows), changing the Queue list (already user-resizable up to 900 px).

## Decisions

- **One shared page-column class** exported next to `PageHeader` (`pageColumn`), so the six pages can't
  drift apart again. Alternative: a `<PageColumn>` component; a class string is enough and keeps each
  page's own extra classes simple.
- **Caps, not full width**: 1152 px / 1408 px keep form rows and descriptions readable; filling 3200 px
  would give lines of 400+ characters.
- **Live output centred only from 1920 px**: below that the pane is roughly as wide as the column, so
  centring would only add a ragged left margin on ordinary screens.

## Risks / Trade-offs

- [Settings forms get wider rows on ultrawide] → capped at 1408 px; inputs are already in grids.
- [No automated check of CSS] → web tests cover pure logic only; verified with headless screenshots at
  1440, 1920 and 3440 px and a 320 px check.
