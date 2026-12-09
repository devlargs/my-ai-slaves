# Design

## Context

`Markdown` (`packages/web/src/components/markdown.tsx`) renders every agent reply. Its table override wraps the table in
an `overflow-x-auto` box, so a wide table is cut off and must be panned on a phone. A cell does not know its column
heading, so a stacked layout needs the heading passed to it.

## Decisions

- **Breakpoint `md` (768 px).** Phones are always below it; a narrow desktop window at 768–1023 px keeps the grid, as
  the detail pane there is wide enough for it.
- **Headings from the table's own header row.** A pure helper maps each body cell of a table node to its column heading
  (`markdown-table.utils.ts`), so the rule is testable without a DOM. The table override passes the map to its cells
  through a context, so the cell components keep their current signatures and no string parsing happens in JSX.
- **CSS does the layout.** Below `md` the table, its rows and cells become blocks, the header row is hidden, and each
  cell's heading is shown as a small label above the value. From `md` up the label is hidden and the original grid
  classes apply. One markup serves both layouts; no JavaScript measures the width.
- **Scroll wrapper kept, not removed.** The `overflow-x-auto` box stays for wide tables at `md` and up, where a table
  wider than its pane (e.g. many columns) still needs to scroll rather than squeeze.

## Risks

- A cell with no heading (ragged rows) shows no label; it still renders its value.
