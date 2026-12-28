## Why

An opened repository shows every setting at once: nine fields of equal weight in two uneven columns, a Save button on
each, a help line under each, and the page's intro and Register card above it. What is used daily (prompts, scripts) is
hard to find among what is set once.

## What Changes

- An opened repo's card has four tabs: Repo prompts (first), Scripts, GitHub issues and Settings. Repo prompts and
  Scripts show their counts, and Scripts how many are running.
- Settings is one list of rows, name and help on the left and the control on the right. A field's Save shows only once
  the field has changed.
- Commit graph and Terminal are buttons on the right of the card header, outside the part that opens the card.
- A repo opened from the grid is shown alone: the page's intro and the Register card are hidden until you go back.
- The Scripts list no longer has its own fold; it is the Scripts tab.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `repo-management`: tabs on an opened repo, and what the page shows around a repo opened from the grid.
- `repo-scripts`: scripts are a tab with counts instead of a collapsible section.

## Impact

Web Repos page only (`packages/web/src/pages/repos`, `components/repo-prompts`, `components/repo-scripts`) and
`design.md`. No server, API or data change. Same on macOS and Windows.
