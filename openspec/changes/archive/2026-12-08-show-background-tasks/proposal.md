# Proposal

## Why

When the Claude CLI runs subagents or commands in the background, a task's live output only says "Waiting on
3 background tasks: <names>…" for minutes at a time. You can't tell what each one is doing, whether one is stuck,
or what it found: the subagents' own messages and tool calls are dropped (left to the raw view), so a run that
fans out looks idle.

## What Changes

- The live output of a running task gets a **Background tasks** list under the working row: one row per task the
  CLI runs in the background (a subagent or a command), with its name, kind, state (running, done, failed,
  stopped), how long it has run, and its latest step (the tool it last used, its token and tool-call counts).
- Clicking a row opens that task: its header (name, kind, state, time, counts), what the subagent says and every
  tool call it makes (same compact rows, openable, as the main output), updating live, and its final summary
  once it ends. A background command shows its command and how it ended.
- Finished background tasks stay in the list (marked done/failed/stopped) until the task's next prompt starts,
  instead of disappearing; tasks still running when the CLI exits are marked stopped.
- The server reads the Claude CLI's task progress messages and the subagents' own messages (until now dropped)
  and streams them to the page, within the existing live-output bounds.
- The working row's text ("Waiting on N background tasks: …") is unchanged.
- Cursor Agent runs report no background tasks; nothing changes for them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-run`: new requirements for the background tasks list, the background task view, and how long finished
  ones stay, and the bound on a background task's activity.

## Impact

- `packages/shared` (stream.ts): new optional fields on the `background` event and new stream events for a
  background task's progress and activity (additive).
- `packages/server` (providers/claude-code/parse-stream.ts): parse `task_progress`, task end status/summary, and
  subagent assistant/user messages (matched by `agent_id`) for backgrounded tasks; tests in providers.test.ts and
  a fake-claude scenario.
- `packages/web` (lib/store.ts, components/live-output.tsx, a new background-task view): list + dialog; pure
  store reducer tests.
- No data file, REST endpoint, or prompt changes; nothing is written to the activity log.
