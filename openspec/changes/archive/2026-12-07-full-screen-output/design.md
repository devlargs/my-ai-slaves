# Design

## Context

`LiveOutput` renders a task's output in both the queue's task detail and History. It holds the view state (Full view,
Raw output, how many earlier rows are shown), subscribes to raw lines only while Raw output is on, and keeps the
scroll pinned to the bottom while streaming.

## Goals / Non-Goals

**Goals:** one click to read the output full window; nothing about the output changes except its size.

**Non-Goals:** a full-screen composer or reply box; remembering full screen; the browser Fullscreen API (hides
the OS window chrome, behaves differently in Electron and needs a user-gesture permission).

## Decisions

- **Same element, restyled.** Full screen switches the panel's root to a fixed overlay covering the window
  (`fixed inset-0 z-50`, the page background, some padding) rather than opening a dialog with a second
  `LiveOutput`. The rows, scroll position, stick-to-bottom, "show earlier" limits and raw subscription all stay as
  they are, so nothing re-mounts or re-subscribes. A Radix dialog was considered (it gives a focus trap and Esc), but
  a second copy would re-render every row and lose the reading position.
- **Esc** is a `keydown` listener on `window`, added only while full screen is on, so the app costs nothing idle.
  It ignores an Esc that another handler already took (`defaultPrevented`), so an open menu or dialog closes first.
- **State is local** (`useState`, reset when `taskId` changes since the component re-keys per task in practice;
  also reset explicitly on `taskId` change).
- **Width:** with Full view off the output column keeps its maximum width and is centred in full screen, so lines
  stay readable on a wide window; Full view uses the whole width, as in the pane.

## Risks / Trade-offs

- [The overlay sits under app dialogs with a higher z-index] → `z-50` matches the dialog layer, and dialogs mount
  later in the DOM so they stay on top.
- [320 px windows] → the toolbar already wraps as a group; the button label is short and never wraps.
