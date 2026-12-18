# Proposal: the task facts always say which model and effort ran, and read more calmly

## Why

The facts under a task's title show "model" and "effort" only when the task picked them, so most tasks never
say which model actually answered or at what effort. The table itself is a run of dim, same-weight monospace
text that is hard to scan.

## What Changes

- The facts table always has a "model" row and an "effort" row. The model is the one the CLI reported when its
  latest run started (e.g. `claude-opus-5-5`); before any run reported one it is the task's pick, else "default"
  (the Settings model or the CLI's own). The effort is the task's pick, else "default" (the CLI's own).
- The table is restyled: small uppercase labels with an icon each, values in readable ink, monospace only for
  code-like values (model, checkout, branch, id), inside a quiet hairline panel. Still two columns at every width.

## Capabilities

### Modified Capabilities

- `task-queue`: "Task facts table" always shows model and effort, with the reported model.

## Impact

`packages/web` only: `task-meta.utils.ts`, `task-meta.tsx`, `meta.tsx`, and their test.
