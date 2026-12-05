# Design

## Context

`packages/web/src/pages/repos-page.tsx` renders `ReposPage` (filter chips, Expand/Collapse all, `#/repos?repo=<id>`
handling, the 30-second reachability refresh) and one `RepoCard` per shown repo. `RepoCard` is a collapsible card whose
body is hidden, not unmounted, so an unsaved repo prompt survives collapsing. The label filter is remembered with
`storageGet`/`storageSet` under `FILTER_KEY`. Running-script repos come from `api.getRunningScriptRepos()` once on open.

## Goals / Non-Goals

**Goals:** a folder-style grid as the default view, one-click access to a repo's full settings, no regression of the
list view, deep links, registration or running-script behaviour.

**Non-Goals:** new server data, drag-and-drop ordering, per-tile settings editing, changing what an expanded card shows.

## Decisions

- **View state in browser storage** (`slaves.reposView` = `"grid" | "list"`, anything else = grid), next to
  `FILTER_KEY`. It is a per-browser display preference, like the filter, so it does not belong in `.data` settings
  and needs no schema change.
- **Opening a repo replaces the grid with its card** (`openId` state) rather than a dialog or an inline expansion in
  the grid. The expanded card is wide (two-column settings, prompts, scripts, commit graph); a dialog would nest
  scroll areas and an inline expansion would reflow the grid. The opened view renders the existing `RepoCard` with
  `expanded` forced and no collapse toggle, plus an "All repositories" ghost button above it.
- **Keep opened cards mounted.** Cards opened during the visit stay mounted but hidden (a `visited` set), matching
  the list view's "hidden, not unmounted" rule so unsaved prompt edits survive going back to the grid.
- **One `RepoTile` component** in the same file: a `<button>`-like `role="button"` article with a large
  `FolderGit2Icon`, name (truncated, full name in `title`), labels (`LabelBadge`), host badge, base branch badge, path
  as tooltip. The graph button reuses the card's `stopPropagation` pattern. Unreachable → `opacity-55` + warning icon
  with the reason tooltip; `needsPath` → warning badge "path not set"; running → small `PlayIcon`/dot "running"
  badge (static, no animation, so idle cost stays nil).
- **Grid layout:** `grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4` inside the page's existing `max-w-4xl`
  column; two columns fit at 320px. Tokens and radii from `tokens.css`/`design.md`; no new colours.
- **View switch:** a two-button segmented control (`LayoutGridIcon` / `ListIcon`, `aria-pressed`, labels as
  `sr-only` under `sm`) on the filter row's right side; Expand/Collapse all render only in list view.
- **Deep link / registration:** the existing `go()` handler and `onRegistered` set `openId` in grid view and expand
  in list view. Running-script repo ids are kept in a `running` set (fetched on open and with the 30-second refresh)
  so tiles can mark them; list view keeps expanding them on open.

## Risks / Trade-offs

- [Opened repo hides the others] → the back button sits at the top and the deep link still works; switching to list
  view gives the old all-at-once page.
- [Running marker can lag up to 30 s] → acceptable for a static marker; the Scripts section inside the opened card
  stays live.
- [Mounted hidden cards cost memory] → only cards the user opened in this visit, same as the list view today.
