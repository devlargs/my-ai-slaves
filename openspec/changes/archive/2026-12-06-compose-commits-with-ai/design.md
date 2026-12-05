# Design

## Decisions

- **A task, not a hidden one-shot call.** The app has no other way to call an AI, and a task brings account fallback,
  live output, review and the "never add hidden text" rule for free: the whole instruction is the task's own message,
  which the user sees in the Queue.
- **No repo prompts.** A repo's default prompts usually say how to handle a coding change (branch, PR). Those would
  fight this task, so it is queued with an empty repo prompt list; the message is self-contained.
- **Account chain and Auto mode.** Same as a task queued with the composer's defaults; Ask/Plan could not commit.
- **Opening the task.** The graph dialog closes and the Queue opens the task. When the Queue page is already showing
  (graph opened from a task), it selects the task instead of waiting for a remount.
- The queue's own rules still apply: if a task is already running on the repo, this one waits.

## Message

```
Compose the staged changes into commits

Split what is staged (`git diff --cached`) into small, logical commits, in a sensible order, each with a clear
message that follows this repo's commit conventions (a one-line summary, and a body when it helps).
Commit only the staged changes: keep the unstaged and untracked changes uncommitted, as they are.
Don't push, switch branches, or amend or rewrite existing commits.
```
