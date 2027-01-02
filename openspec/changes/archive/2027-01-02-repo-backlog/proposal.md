## Why

Some drafts are ideas for later, not work to start soon. They sit in the queue between the tasks that matter now, and
the only way to get them out of sight is to delete them.

## What Changes

- A draft's queue row offers "Add to backlog": the draft leaves the Queue page and is kept for its repo.
- An opened repo's card has a fifth tab, Backlogs, listing that repo's backlog with "Move to drafts" and Discard.
- "Move to drafts" puts the draft back on the Queue page as it was saved.
- Removing a repo that still has backlog is refused, as it is for any other task, and the refusal says where to look.

## Capabilities

### New Capabilities

- `repo-backlog`: keeping drafts for later on their repo, off the Queue page, and bringing them back.

### Modified Capabilities

- `task-queue`: the "Add to backlog" action on a draft's row.
- `repo-management`: the Backlogs tab on an opened repo, and the refusal to remove a repo with backlog.

## Impact

An optional field on tasks in the queue file, one endpoint, the Queue page and the Repos page. No file is rewritten on
load; an older build on the same folder shows backlog items as ordinary drafts. Same on macOS and Windows.
