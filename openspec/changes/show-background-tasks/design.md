# Design

## Context

`ClaudeStreamParser` (packages/server/src/providers/claude-code/parse-stream.ts) already tracks the CLI's tasks
(`task_started`, `task_updated`, `task_notification`, `background_tasks_changed`) and emits a `background` stream
event when one is backgrounded or ends; the web store keeps `LiveState.background` as `{id, description}[]` and
clears it on `run-end`. `workingReason` turns it into "Waiting on N background tasks: …". Messages with
`parent_tool_use_id` set (subagent output) are dropped. `task_progress` is ignored.

Per the Agent SDK reference (code.claude.com/docs/en/agent-sdk/typescript), which documents the same messages
`claude -p --output-format stream-json --verbose` prints:

- `task_started { task_id, tool_use_id?, description, task_type?, is_backgrounded?, … }`
- `task_progress { task_id, tool_use_id?, description, subagent_type?, usage: { total_tokens, tool_uses,
  duration_ms }, last_tool_name?, summary? }`
- `task_updated { task_id, patch: { status?, description?, error?, is_backgrounded?, … } }`
- `task_notification { task_id, status: completed|failed|stopped, output_file, summary, usage? }`
- `background_tasks_changed { tasks: { task_id, task_type, subagent_type?, description }[] }`
- assistant / user messages carry `agent_id` (= the subagent's `task_id`; absent on the main thread). The docs say
  to match on `agent_id`, not `parent_tool_use_id`. Partial stream events are main-thread only.

## Goals / Non-Goals

**Goals:**
- Per-background-task state (kind, status, timing, progress, summary) and activity feed, streamed live.
- Reuse the existing live-output pipeline (one event buffer per task, replayed on open), no new endpoint.

**Non-Goals:**
- Reading a background command's `output_file` (it is a path on the machine running the CLI, possibly over
  SSH); a command shows its description and end state only.
- Writing background activity to the activity log or History; it is live-only, like streamed text.
- Showing a foreground subagent's activity under its Agent tool call (could reuse the same feed later).
- Stopping a background task from the app.

## Decisions

**1. Stream events (packages/shared/stream.ts), all additive.**
- `background` gains optional `taskType?: "agent" | "command" | "other"`, `status?: "completed" | "failed" |
  "stopped"` and `summary?: string` (set on `done: true`). `task_type` `local_agent`/`remote_agent` → `agent`,
  `local_bash` → `command`, else `other`; a missing `task_type` with a `tool_use_id` of an `Agent`/`Task` tool call
  → `agent`. Existing consumers keep working.
- New `{ kind: "background-progress"; id; lastTool?; summary?; tokens; toolUses; durationMs }` from
  `task_progress`, only for tasks already shown (deduplicated: emitted only when a field changed).
- New `{ kind: "background-activity"; id; event: message | tool-start | tool-end }`: the subagent's text and tool
  calls, built with the same helpers as top-level ones (`summarizeToolInput`, `toolResultText`, `fullText`).
  Alternative considered: tagging ordinary `tool-start` etc. with an `agentId`; rejected because every existing
  consumer (store, activity log writer, working reason) would have to learn to skip them.

**2. Parser attribution.** Each tracked task keeps `{ description, shown, toolUseId?, pending: activity[] }`.
A message with `agent_id` matching a task feeds it; without `agent_id`, fall back to `parent_tool_use_id` ===
the task's `tool_use_id`. While a task isn't shown yet (foreground), its activity is buffered (last 300) and
flushed right after its `background` start event when it gets backgrounded, so the view includes what it did
before the move. Activity of a task never backgrounded is dropped when it ends. The subagent still does not set
`agentOutput`-related facts differently (unchanged).

**3. Run end.** On `run-end` the store marks still-running entries `stopped` instead of clearing the list; on a
`user` event (next prompt starts) it clears the list. The server needs no change for this: both events are already
in the buffer, so a replay rebuilds the same state.

**4. Web state.** `LiveState.background` becomes
`{ id, description, kind, status: "running"|"completed"|"failed"|"stopped", startedAt, endedAt?, progress?,
summary?, items: LiveItem[], dropped: number }`. `startedAt`/`endedAt` are the time the event was applied (the
replay of a running task has no times: the store records `Date.now()` at apply, so a replayed row's elapsed time
starts at open; `progress.durationMs` from the CLI is preferred when present). Entries are replaced, never mutated,
as now. `workingReason` counts only `status === "running"` ones, so its text is unchanged. Activity items reuse
`applyEvent`'s tool / message logic through a small shared helper so a subagent's tool-end updates its own
tool-start.

**5. UI.** `BackgroundTasks` (components/background-tasks.tsx) under `WorkingRow`, also shown after the run while
entries remain: compact rows (status icon, name truncated, kind badge, elapsed, latest step), wrapping at 320px.
Clicking opens a `Dialog` (existing ui/dialog.tsx) with the header and the feed rendered by the existing
`LiveRow`/`ToolRow` (exported from live-output.tsx), lazily windowed like the main output, with "N earlier steps
dropped" when `dropped > 0`. Spinners use `pause-when-inactive`; elapsed timers tick with `useNow` only while a
listed task is running and the window is active. No toast or alert.

**6. Bounds.** Server side, the new events go into the same 5000-event buffer (consecutive
`background-progress` for the same task replace the previous one in the buffer, like coalesced `text-delta`, so
progress spam can't push real output out). Web side, each entry keeps its newest 300 items.

## Risks / Trade-offs

- [The CLI may not stream a backgrounded subagent's messages in every version] → the row still shows progress
  from `task_progress` and the summary from `task_notification`; the view says "No activity reported by the CLI
  yet." when the feed is empty.
- [`agent_id` missing on older CLIs] → `parent_tool_use_id` fallback; if neither matches, the message is dropped
  as today.
- [Busy subagents fill the 5000-event buffer and push out main output on replay] → progress coalescing, and the
  300-per-task cap is also applied server-side when buffering pre-background activity; acceptable since the main
  output is rebuilt from the activity log after it rotates anyway.
- [Times after a replay are approximate] → prefer the CLI's `duration_ms` when known.

## Migration Plan

Additive stream fields only; no data files touched. An older page receiving the new event kinds ignores them
(`applyEvent` has no case for them). Rollback is reverting the commit.
