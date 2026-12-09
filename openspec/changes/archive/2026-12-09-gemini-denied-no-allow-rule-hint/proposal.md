# Proposal

## Why

The failure for a Gemini run that only met denied permissions suggests an allow rule such as `command(ls)` in the
Antigravity CLI's settings file. Trying it on agy 1.5.27 showed such rules match by prefix only: `command(ls)` also
ran `ls && touch pwned`. An allow rule therefore lets any command through, which is no safer than the skip-permissions
mode, and in Ask or Plan it would quietly let a read-only run change files.

## What Changes

- The failure no longer suggests allow rules. Outside Ask and Plan it points to the skip-permissions mode in Settings.
  In Ask and Plan it says Gemini can read files there but not run commands, and that a normal task can.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-run`: Antigravity denied actions fail an empty run.

## Impact

- The failure message in `packages/server/src/providers/antigravity/parse-stream.ts` and its test.
