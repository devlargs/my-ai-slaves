# Design

## Context

The server sends `notify` to every page that follows the queue when a run ends for good, but before the
`queue.updated` that shows the new state. It sends none for a cancel, discard or pause, nor for a hidden repo's task.

## Goals / Non-Goals

**Goals:** one pleasant sound when the queue is done, on macOS and Windows, in the browser and the desktop app.

**Non-Goals:** settings, a sound per task, sound from the server process.

## Decisions

- **Decide on `notify`, in the page:** play when the task list then has nothing pending or running. Comparing queue
  states instead would need to tell a finished run from a discard. "Task still running" is also a `notify`, but its
  task is running, so it never plays.
- **The server sends that `notify` after the queue update** (it was before), so the page's list is already right.
- **Synthesized with Web Audio:** four rising notes (C5, E5, G5, C6) with a soft attack and a bell-like decay, about
  1.5 seconds at low volume. No audio file to license or ship, no CSP change, same sound on both systems.
- **One audio context per chime, closed after it:** nothing is held while idle.
- **A Web Lock held while it plays** (skipped when taken) gives one chime across tabs and for tasks ending together.
  A tab takes it only once its audio is running, so a tab that may not play never silences one that may.

## Risks / Trade-offs

- A browser tab never clicked since loading can't play sound → silent; the desktop app has no such limit.
- The desktop app and a browser tab open together each chime (they share no lock) → accepted.
