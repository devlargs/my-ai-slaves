# Proposal

## Why

Copying an agent's reply from a task's output means dragging a selection across rendered markdown, which loses
the markdown and is fiddly on a long reply. A right-click on the reply should offer to copy it.

## What Changes

- Right-clicking an agent reply in a task's output (task detail, History, a background task's view, full screen
  or not) opens a small menu with **Copy**, the first of the reply's actions (more can come later).
- Copy puts the text the user selected inside that reply on the clipboard; with nothing selected there, the whole
  reply as written (its markdown).
- Right-clicking anywhere else in the output keeps the normal behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-run`: new "Copy a reply" requirement.

## Impact

- `packages/web` only (live output rows, a pure helper for what Copy takes).
