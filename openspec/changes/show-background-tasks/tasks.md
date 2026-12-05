# Tasks

## 1. Stream contract

- [ ] 1.1 In `packages/shared/src/stream.ts` add optional `taskType`, `status`, `summary` to the `background` event and the new `background-progress` and `background-activity` events (design §1); verify `npm run typecheck` passes in every package

## 2. Server: parse background tasks

- [ ] 2.1 In `ClaudeStreamParser` map `task_type`/`tool_use_id` to `taskType`, and put `status` + `summary` on the done event from `task_notification` / `task_updated` (`failed`/`killed` → failed/stopped); verify with new cases in `test/providers.test.ts`
- [ ] 2.2 Emit `background-progress` from `task_progress` for shown tasks, only when something changed; verify a test where two identical progress lines give one event
- [ ] 2.3 Attribute subagent assistant/user messages by `agent_id` (fallback `parent_tool_use_id` = task `tool_use_id`) into `background-activity` events, buffering (last 300) while the task is not yet backgrounded and flushing after its start event; verify tests for: backgrounded subagent's text + tool call + result, foreground-then-backgrounded flush, never-backgrounded task emits nothing, and top-level events unchanged
- [ ] 2.4 In `queue-service.ts` coalesce consecutive `background-progress` events for the same task in the live buffer, and confirm the activity-log writer ignores the new kinds; verify with a queue-service test that the replay holds one progress event and the activity log has no background entries
- [ ] 2.5 Add a `background` scenario to `test/fixtures/fake-claude.mjs` (a backgrounded subagent with progress, one tool call, a notification with summary) and a run test asserting the streamed events reach the task's live buffer

## 3. Web: state

- [ ] 3.1 Extend `LiveState.background` entries (design §4) and `applyEvent`: start/progress/activity/end, mark running ones `stopped` on `run-end`, clear on `user`, keep 300 items per entry with a `dropped` count; verify with pure store tests in `packages/web` (including a replay of the same events giving the same state)
- [ ] 3.2 Make `workingReason` count only running entries; verify its existing tests pass and a new case with one done + two running says "Waiting on 2 background tasks: …"

## 4. Web: UI

- [ ] 4.1 Export `LiveRow`/`ToolRow` from `live-output.tsx` and add `components/background-tasks.tsx`: the list under the working row (also after the run while entries remain), rows with status icon, name, kind, elapsed, latest step; `pause-when-inactive` spinners; wraps at 320px; verify in the browser on a scratch server (`SLAVES_DATA_DIR`, `SLAVES_PORT`) with the fake-claude background scenario
- [ ] 4.2 Add the background task dialog (existing `Dialog`): header (name, kind, state, time, tokens, tool calls), live feed rendered with `LiveRow` and lazily windowed, "N earlier steps dropped", final summary, "No activity reported by the CLI yet." when empty; verify by opening a running and a finished task in the scratch app at 320px and desktop widths
- [ ] 4.3 Run `npm test`, `npm run typecheck`, `npm run lint` and `openspec validate --all --strict`; all pass

## Workflow follow-up

- Archive the change (`openspec archive show-background-tasks`), then commit code + archived change + updated specs in one Conventional Commit (`feat(task-run): …`) and push to `main`.
