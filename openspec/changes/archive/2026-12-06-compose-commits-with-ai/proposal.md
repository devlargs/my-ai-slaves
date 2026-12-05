# Proposal

## Why

Staged changes often hold several unrelated pieces of work. Splitting them into tidy, well-described commits by
hand is tedious; GitKraken offers "Compose commits with AI" next to its commit box for this. The app already runs AI
CLIs on a repo through its task queue, so the WIP panel can hand the job to a task.

## What Changes

- The WIP panel's commit box gets a "Compose commits with AI" button next to "Commit options".
- It is enabled only when something is staged, no merge is in progress, nothing is conflicted and no graph action is
  running.
- Clicking it queues an ordinary task on that repo (account chain, Auto mode, no repo prompts) whose visible message
  asks the AI to split the staged changes into logical commits, keeping unstaged changes uncommitted and not pushing,
  switching branches or rewriting existing commits. The graph closes and the new task opens in the Queue.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `commit-graph-actions`: adds "Compose commits with AI".

## Impact

- `packages/web`: the WIP panel (button), a pure helper building the task request, the Queue page opening a task
  asked for while it is already showing. No server, data or API change: it uses `POST /api/tasks`. Same on macOS and
  Windows.
