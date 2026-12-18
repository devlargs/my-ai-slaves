# Design: long-run check

## Decisions

- **Server-side timer.** The 20 minutes are counted by the server per run (from the run's start), so the
  notification goes out even when no page is open. When it fires, the task gets `askContinue: true` in the queue
  file (so every page and machine sees the question) and a "Task still running" notification is sent.
- **Keep running** clears `askContinue` and starts another 20-minute timer for the same run.
- **Pause and run next** reuses the queue pause's stop: the run is cancelled with `paused` set on the live run, so
  `recordRunEnd` puts it back to pending with its output kept. The task also gets `paused: true`, which the
  scheduler treats as "not startable" with its own waiting note. Resuming deletes the flag and ticks.
- Any run end, and a restart, clears `askContinue` (the question is about a run that no longer exists).
- New fields are optional with no zod default (storage rule). Both are absent when false.
- The threshold is a constant (20 min); tests pass a shorter one through `QueueDeps.longRunMs`.
- A paused task can also be paused/resumed while pending (the same endpoint); the UI only offers Pause from the
  question, and Resume on a paused task.
