## Why

In a short window (one docked to the bottom half of the screen, a small laptop) the Queue page cut off the composer
under the list and the reply box under the task view: the box to type in, or its Queue / Reply button, sat below the
window edge with no way to scroll to it. It happened in the desktop app on macOS and Windows alike.

## What Changes

- The composer always stays in the Queue panel: the task list gives up its height first, and when even that isn't
  enough the composer scrolls inside itself.
- The task view's reply box always stays at the bottom of the pane: on wide windows the title, tabs and task message
  above it scroll inside the pane (the tab area keeps a minimum height) and the reply box never shrinks.
- In windows under 640 px tall the two message boxes start smaller.

## Capabilities

### Modified Capabilities
- `ui-shell`: a requirement that the composer and the reply box stay on screen in short windows.

## Impact

- `packages/web`: pages/queue/composer.tsx, pages/queue/task-detail.tsx (TaskDetail, ReplyBox).
