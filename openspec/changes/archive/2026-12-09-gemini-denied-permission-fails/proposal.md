# Proposal

## Why

A Gemini task that needed a shell command did nothing and still showed "Finished. Ready for review." The Antigravity CLI
can't ask for permission when it runs headless. Ask and Plan run it with `--mode plan`, and an account without
`--mode auto` falls back to the CLI's review mode. In both cases the CLI denies the command, the agent stops with no
reply, and the CLI's result still says `SUCCESS`, listing the denial in `denied_actions`. The denied tool step also
arrives as `state: ERROR`, which the run didn't read, so the tool call never showed its error.

## What Changes

- An Antigravity result that reports denied actions and has no agent reply makes the task fail. The failure says what
  was denied and how to allow it (the skip-permissions mode in Settings, or a `permissions.allow` rule in the CLI's
  settings file).
- A tool step that ends with `state: ERROR` ends its tool call with the step's error, the same as a DONE step that
  carries one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-run`: Antigravity run ends with its result.

## Impact

- `packages/server/src/providers/antigravity/parse-stream.ts` and its tests. No data file, API or UI changes.
