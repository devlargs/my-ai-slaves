## Why

Closing a loaded draft (the X on the "Editing draft" bar) leaves its message, files and prompts in the composer.
The next Queue or Save draft then makes a second copy of the draft, and the user has to empty the box by hand.

## What Changes

- Closing the loaded draft also empties the composer: message, attached files and bound saved prompts are
  cleared, each repo's default prompts are ticked again and the mode goes back to Auto.
- The saved draft stays in the queue as it was. Unsaved edits made in the composer are dropped.
- The repo, account, model and effort picks stay, as they do after queueing.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: "Drafts" calls the button "close"; a new requirement says closing empties the composer.

## Impact

Web composer only (`packages/web/src/pages/queue`). No server, API or data change. Same on macOS and Windows.
