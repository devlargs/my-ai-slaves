# Tasks

## 1. Reproduce and test

- [x] 1.1 Reproduce in the app: open a task with an override and a long id at 320 px and 1440 px; record that the values are truncated and the labels do not line up
- [x] 1.2 Extract the row-building rule (which facts show, in what order, with what label) into a pure helper in `task-meta.utils.ts`, typed explicitly, and add a web test in `packages/web/test/` that fails for the current behaviour (no row for an unset fact, the order list, the "mode" row only when not auto)

## 2. Layout

- [x] 2.1 Make `TaskMeta` render a two-track grid (`max-content` label, `minmax(0, 1fr)` value) instead of a wrapping flex line
- [x] 2.2 Make `Meta` render its label and value as direct grid items through a `contents` wrapper; remove `truncate` from the value and let long values wrap
- [x] 2.3 Keep the "from" issue link and the id as values; keep the component under the file-size limit

## 3. Verify

- [x] 3.1 `npx vitest run` in `packages/web` passes, including the new helper test
- [x] 3.2 Run the app and check the open task view at 320, 375 and 1440 px: labels align, the id wraps and is readable, nothing scrolls sideways, on a task with a checkout
- [x] 3.3 `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` pass

## 4. Workflow follow-up

- Not checked in the live app: the "old branch" row (a task with a branch and no checkout) and the "from" issue-link row (needs a GitHub issue). Both are covered by the `taskFacts` unit tests and render through the same `Meta` row.
- Archive the change with `openspec archive task-facts-table`, so `openspec/specs/task-queue/spec.md` gains the new requirement, and commit the code, the archived change and the updated spec in one commit on main.
