# Proposal

## Why

The Repos page is one long column of full-width rows: with a dozen repos the name, labels, path, branch and account
chain of every repo run together and it is hard to scan or find one. A folder-style grid of tiles, like a file
manager, shows many repos at a glance; the list stays for people who want the dense row view.

## What Changes

- The Repos page gets a **Grid / List** view switch next to the label filter. **Grid is the default**; the pick is
  remembered across visits.
- **Grid view**: each shown repo is a folder tile (large folder icon, display name, labels, SSH host, base branch),
  sorted and filtered exactly like the list. Tiles flag an unreachable repo, a repo whose path isn't set on this
  computer, and a repo with a script running. Each tile keeps its commit-graph button.
- Clicking a tile opens that repo on its own: the grid is replaced by the repo's full, expanded card (every setting,
  prompts, scripts, Remove) with an "All repositories" back button. Removing the repo there goes back to the grid.
- **List view**: today's collapsible cards with Expand all / Collapse all, unchanged.
- The `#/repos?repo=<id>` deep link, a newly registered repo, and repos with a script running keep working in both
  views: in grid view the link and a new registration open that repo; running-script repos are marked on their tile
  instead of starting expanded.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `repo-management`: "Repos page layout" now has a Grid (default, remembered) and a List view, how a tile opens its
  repo, and how deep links work in each view; "New repo defaults" › "Opened after registering" opens the repo in
  either view.
- `repo-scripts`: "Repos with running scripts open on the Repos page" says what grid view shows (a running marker on
  the tile) instead of only list view's expanded card.

## Impact

- `packages/web/src/pages/repos-page.tsx`: view switch, grid of tiles, single-repo view; the existing `RepoCard` is
  reused for the list and for the opened repo.
- A new browser-storage key for the picked view (like the label filter's); no `.data` file, schema, server, REST or
  WS change. Works the same on macOS and Windows (web UI only).
