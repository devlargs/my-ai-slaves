# Tasks

## 1. View switch

- [x] 1.1 Add the `slaves.reposView` preference (default grid, unknown value = grid) and a pure `parseReposView` helper with a Vitest test in `packages/web` covering default, `list`, `grid` and garbage values
- [x] 1.2 Add the Grid / List segmented switch to the filter row (shown whenever there are repos), show Expand all / Collapse all only in list view, and verify by switching views, reloading, and seeing the pick kept

## 2. Grid view

- [x] 2.1 Add `RepoTile` (folder icon, name, labels, host, base branch, path tooltip, graph button, unreachable / path-not-set / running markers) and render the filtered, sorted repos as a 2/3/4-column grid; verify at 320px and desktop width in the dev server
- [x] 2.2 Track running-script repo ids in a set (on open and on the 30-second refresh) so tiles show the running marker while list view still starts those cards expanded; verify with a running script
- [x] 2.3 Open a repo from a tile (click or Enter): replace the grid with its expanded `RepoCard` and an "All repositories" button; keep opened cards mounted but hidden so unsaved prompt edits survive; removing the opened repo returns to the grid; verify each in the dev server

## 3. Links and registration

- [x] 3.1 Make `#/repos?repo=<id>` open the repo in grid view and expand + scroll in list view, and make a new registration open/expand the new repo; verify both links (e.g. from the Running Scripts page) in both views
- [x] 3.2 Run `npm test`, `npm run typecheck` and `npm run lint` and verify all pass

## Workflow follow-up

- Archive the change (`openspec archive repos-grid-view`), run `openspec validate --all --strict`, then commit code + archived change in one `feat(repos):` commit and push to main.
