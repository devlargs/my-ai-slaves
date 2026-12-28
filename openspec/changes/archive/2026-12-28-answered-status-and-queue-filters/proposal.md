# Proposal: Answered status, dropdown filters and a repo filter

## Why

A finished Ask or Plan task is listed as "review" although it changed nothing to review, so questions and plans are mixed
with work that needs checking. The queue's filter is a row of eight chips that takes several lines and allows one pick at
a time, and neither the Queue nor History can be narrowed to a repo.

## What Changes

- A task whose finished run was Ask or Plan shows as **Answered** instead of Review: its own badge, group, filter,
  sidebar count wording and notification. Auto tasks stay Review. Pinning, replying and finishing work the same.
- The queue's status chips become a **Status** dropdown where several statuses can be ticked.
- A **Repo** dropdown, also multi-select, on the Queue and History pages (one shared component). History filters on the
  server, because it is paged.
- Cancelling a queued reply, or bringing a task back from History, gives the task the mode of the run it is showing, so
  a cancelled question doesn't turn finished Auto work into "Answered".

Out of scope: remembering filters, filtering History by outcome, new stored task statuses.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-review`: what Answered means; cancelling a reply restores the mode.
- `task-queue`: Status and Repo dropdowns, grouping, search, Latest and Clear.
- `task-history`: repo filter; mode of a task put back on the queue.
- `task-run`, `ui-shell`: notification title, sidebar count.

## Impact

`packages/shared` (one helper, `HistoryPage.repos`), `packages/server` (`GET /api/history?repo=`, notification, mode on
cancel and restore), `packages/web` (dropdowns, badge). No data file changes.
