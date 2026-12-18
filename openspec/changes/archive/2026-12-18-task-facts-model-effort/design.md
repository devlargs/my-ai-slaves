## Decisions

- **Model source.** The CLI's `init` event carries the model it runs with; the web store already keeps it in the
  task's live items. The latest non-empty one wins, so a fallback to another account or provider shows the model
  that actually ran. No server or data-file change.
- **Effort.** No CLI reports it back, so it is the task's pick or "default".
