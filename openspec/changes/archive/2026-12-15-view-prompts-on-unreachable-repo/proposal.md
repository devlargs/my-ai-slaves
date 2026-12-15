# Proposal

## Why

When a repo is unreachable on this computer (for example a remote repo whose SSH host only another computer can reach), its
whole settings card is dimmed and locked, including its repo prompts. The prompts live in the data folder, not in the repo,
so there is no reason to hide them: someone on another platform should still be able to open and read them.

## What Changes

- An unreachable repo's "Repo prompts" section SHALL stay readable: not dimmed, and each prompt can be opened to read its
  text and files.
- While the repo is unreachable the section SHALL be read-only: no adding, editing, saving, reordering, Default switching or
  deleting. Default prompts still show they are default.
- The rest of the unreachable repo's settings stay dimmed and locked as before.

## Capabilities

### New Capabilities

### Modified Capabilities

- `repo-prompts`: prompts of an unreachable repo can be read but not changed.
- `repo-management`: the locked settings of an unreachable repo leave its repo prompts readable.

## Impact

Web app only (repo card, repo prompts editor, attachment chips). No data or API change.
