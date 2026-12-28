# task-run Specification

## Purpose

Defines how queued tasks are scheduled and run through the Claude Code and Cursor Agent CLIs: what starts next, how a
run is launched in the repo as it is checked out, how its output is shown live, and how a run ends, is stopped or is
interrupted.

## Requirements

### Requirement: Pending tasks start in queue order
The system SHALL start pending tasks in their stored queue order, up to the Settings "max parallel tasks" running at once, skipping a task that has to wait and going on to later ones.

#### Scenario: Slots full
- **GIVEN** max parallel tasks is 2 and two tasks are running
- **WHEN** a third task is pending
- **THEN** it waits with the note "Waiting for a free slot (2 of 2 running)."

#### Scenario: Earlier task waits, later one starts
- **GIVEN** the first pending task's repo is busy and the second's repo is free
- **WHEN** the scheduler runs
- **THEN** the second task starts

### Requirement: A repo is in at most one running task
The system SHALL NOT start a task while any of its repos (main or other) is in a running or starting task, and SHALL start the next waiting task on that repo as soon as the run ends. This is the one home of this rule; `cross-repo-tasks` refers to it.

#### Scenario: Second task on the same repo
- **WHEN** a task is queued on a repo that another task is running in
- **THEN** it waits with "Waiting for the other task on this repo to finish."

#### Scenario: Busy other repo
- **WHEN** a task's other repo is in a running task
- **THEN** it waits with "Waiting for the other task on <repo> to finish."

#### Scenario: Run goes to review
- **WHEN** the running task on the repo goes to review
- **THEN** the next pending task on that repo starts right away

### Requirement: Waiting tasks say why
The system SHALL show a waiting note on each pending task that cannot start, naming why: a paused queue or task, no free slot, busy repo, repo unregistered, unreachable or without a path on this machine, a git action in progress, a task that could not be set up, no account available (with when the next frees up), an account's CLI that failed to start, an account being deleted, a hidden repo or another active machine. This is the one home of the waiting notes.

#### Scenario: Unreachable repo
- **WHEN** a pending task's repo cannot be reached (as defined in `repo-management`)
- **THEN** it waits with "Unable to load <repo> at this time (<reason>). Retrying automatically." and starts once the repo is reachable again

#### Scenario: Path missing
- **WHEN** a pending task's repo has no path on this machine (as defined in `cloud-sync`)
- **THEN** it waits with "Waiting for <repo>'s path on <this machine>: set it on the Repos page."

#### Scenario: Git action in the repo
- **WHEN** a commit-graph action is running in the task's repo (as defined in `commit-graph-actions`)
- **THEN** the task waits with "Waiting for a git action on this repo to finish." and starts once it is done

#### Scenario: Paused queue
- **WHEN** the queue is paused (see Pause the queue)
- **THEN** every pending task waits with "Queue paused. Resume it to start tasks."

#### Scenario: Other conditions
- **WHEN** the repo is hidden, or another machine is active
- **THEN** the task waits as defined in `visibility` and `active-machine`

#### Scenario: A task you paused
- **WHEN** you paused a task
- **THEN** it waits with "Paused by you. Resume it to run it again."

### Requirement: Waiting notes for other repos
The repo reasons for waiting (busy, no longer registered, unreachable, path missing, git action in progress) SHALL apply to a cross-repo task's other repos as well as its main repo, naming the other repo.

#### Scenario: Other repo unreachable
- **WHEN** a pending cross-repo task's other repo cannot be reached
- **THEN** it waits with "Unable to load <repo> at this time (<reason>). Retrying automatically."

### Requirement: Account picked per run
The system SHALL run each task on the first usable account from the task's picked subscription followed by the repo's account chain, as defined in `subscriptions`; a reply SHALL only use an account of the provider its session was recorded on.

#### Scenario: Picked subscription
- **WHEN** a task has a picked subscription that is usable
- **THEN** it runs on that subscription before the chain is tried

#### Scenario: Reply on a Claude session
- **WHEN** a reply's session was recorded on a Claude Code account
- **THEN** it never runs on a Cursor account

### Requirement: Run happens in the checkout as it is
The system SHALL start the CLI with the repo's folder as working directory, without changing branches or requiring a clean tree (`repo-safety`), and SHALL record the checked-out ref and commit once, on the task's first run, for its diff (`task-review`). This is the one home of the recorded checkout.

#### Scenario: Uncommitted changes
- **GIVEN** a repo with uncommitted edits on branch "feature/mine"
- **WHEN** a task runs there
- **THEN** it starts without waiting and the repo is still on "feature/mine" with the edits in place

#### Scenario: Checkout recorded once
- **WHEN** a task's first run starts
- **THEN** the task shows "started on <ref>@<short commit>" and later runs keep that recorded checkout

### Requirement: Running state recorded
The system SHALL mark a task "running" with its current account and the platform it runs on before the CLI starts, and SHALL show it as running with "Running on <account>".

#### Scenario: Task starts
- **WHEN** a task starts
- **THEN** its status is running, its account is shown and it records which platform (mac, windows, linux) runs it

### Requirement: Prompt sent on standard input
The system SHALL send the assembled prompt (as defined in `prompt-assembly`) to every CLI on standard input, never as a command-line argument, and SHALL spawn the CLI with an argument array, without a shell and with no visible window on Windows.

#### Scenario: Long prompt on Windows
- **WHEN** a task's prompt is longer than Windows' command-line limit
- **THEN** it still reaches the CLI in full

### Requirement: Claude Code arguments
The system SHALL run Claude Code as `-p --output-format stream-json --verbose --include-partial-messages --permission-mode <mode> --permission-prompts none --settings {"autoContinueAtUsageLimit":false,"attribution":false}`, then the disallowed tools, then `--model`, `--effort`, `--resume` and one `--add-dir` per extra folder when they apply.

#### Scenario: Plain task
- **WHEN** a task with no model, effort or files runs on Claude Code in Auto
- **THEN** the permission mode is the Settings one and no --model, --effort, --resume or --add-dir is sent (unless Settings sets a model)

#### Scenario: Usage limit not waited out
- **WHEN** a Claude run hits a usage limit
- **THEN** the CLI does not wait for the limit to reset, so the app can fall back (as defined in `subscriptions`)

#### Scenario: No attribution setting
- **WHEN** a Claude run starts
- **THEN** its `--settings` turns attribution off, as required by `security` › No AI attribution in commits or PRs

#### Scenario: Scheduled wakeups disallowed
- **WHEN** a Claude run starts
- **THEN** `ScheduleWakeup` and `CronCreate` are in the disallowed tools (beside those defined in `repo-safety`), so a finished run is not kept alive by a /loop timer

### Requirement: Cursor Agent arguments
The system SHALL run Cursor Agent as `-p --output-format stream-json --stream-partial-output --trust --workspace <repo folder>`, then the mode flags (Settings auto-review: `--auto-review`; force: `--force`; allowlist: none), the Settings `--model` when set, `--resume` for a reply and one `--add-dir` per extra folder.

#### Scenario: Force permission mode
- **WHEN** Settings sets Cursor's permission mode to force and a task runs in Auto
- **THEN** `--force` is sent

### Requirement: Isolated login per local account
The system SHALL run a local Claude account with `CLAUDE_CONFIG_DIR` and a local Cursor account with `CURSOR_CONFIG_DIR` set to that account's own config folder, and a remote account with the server's own login.

#### Scenario: Two Claude accounts
- **WHEN** tasks run on two local Claude accounts
- **THEN** each CLI gets its own account's config folder

### Requirement: Session resumed for replies
The system SHALL resume a reply's recorded CLI session with `--resume <session id>`; when the reply runs on a different local Claude account than the session's, it SHALL pass the session transcript's full path so the other account can resume it.

#### Scenario: Reply on another Claude account
- **GIVEN** a session recorded on Claude account A
- **WHEN** its reply runs on Claude account B
- **THEN** B's CLI gets `--resume` with A's transcript file path

### Requirement: Live output streamed
The system SHALL stream a running task's output to an open task view: "you said" (the message or reply, prompt names, file names, skills), the session start, the agent's text as it is written, its messages, tool calls with their results, file edits and warnings (API retries, permission denied, a permission mode the CLI did not start in, approaching or reached usage limits).

#### Scenario: Opening a running task
- **WHEN** a running task is opened
- **THEN** its output so far is replayed and new output appends live

#### Scenario: Output after a restart
- **WHEN** a task whose live output is no longer in memory is opened
- **THEN** its output is rebuilt from its activity log (messages, tool calls, file edits, warnings, what was sent), without streamed text or raw lines

#### Scenario: Usage-limit figures
- **WHEN** a Claude run reports the subscription's 5-hour and weekly usage
- **THEN** it is stored for the account (as defined in `subscriptions`) and not shown in the live output

### Requirement: Live output bounded
The system SHALL keep at most 5000 events per task's live output (text streamed as one message counting as one event) and at most 5000 raw lines or 4,000,000 characters of raw output, dropping the oldest first.

#### Scenario: Very long run
- **WHEN** a run produces more than 5000 events
- **THEN** the oldest are dropped and the newest kept

### Requirement: Full view and tool details
The system SHALL show each tool call as one line by default, openable with a click to show its whole input and output, and SHALL offer a "Full view" switch that shows every call in full.

#### Scenario: Open one call
- **WHEN** the user clicks a compact tool call that has more to show
- **THEN** its full input and output appear

### Requirement: Raw output view
The system SHALL offer a "Raw output" switch showing the CLI's raw stdout and stderr lines, sending raw lines to the page only while that view is open, and saying "No raw output kept for this task." when none is kept.

#### Scenario: Raw view closed
- **WHEN** no task view has Raw output on
- **THEN** no raw lines are sent to the page

#### Scenario: Raw view opened
- **WHEN** the user turns Raw output on for a running task
- **THEN** the kept raw lines are replayed and new ones append

### Requirement: Per-prompt timer
The system SHALL show on each "you said" bubble a timer from when its run started, counting up while it runs and showing the run's total once the run ends; History SHALL show the same from the activity log.

#### Scenario: Run ends
- **WHEN** a run ends (finished, failed, stopped, limit, interrupted)
- **THEN** its prompt's timer stops at the run's duration

### Requirement: Working reason row
The system SHALL show, while a task runs and nothing streams, a row saying what it is doing: "Starting the CLI", "Waiting for the model's first reply", "Thinking", "Thinking about what <tool> returned", "Retrying the model's API", "Compacting the conversation (it got too long for the model)", "Waiting on N background task(s): <names>", or "The agent is done; waiting for the CLI to exit", with the prompt's elapsed time.

#### Scenario: Background task
- **WHEN** the Claude CLI reports one backgrounded task "run tests"
- **THEN** the row says "Waiting on 1 background task: run tests"

#### Scenario: Agent finished but CLI still open
- **WHEN** the CLI has sent its result but not exited
- **THEN** the row says "The agent is done; waiting for the CLI to exit"

#### Scenario: Nothing from the CLI yet
- **WHEN** a run started and the CLI has written nothing
- **THEN** the row says "Starting the CLI"

### Requirement: Silence warning
The system SHALL tell the page when the CLI last wrote anything (at most every 5 seconds) and SHALL show "the CLI is writing" within 5 seconds of output, "last output <time> ago" after that, and "no output from the CLI for <time>" in the warning colour after 2 minutes of silence.

#### Scenario: Quiet run
- **WHEN** a running CLI writes nothing for 2 minutes
- **THEN** the working row shows "no output from the CLI for <time>" in the warning colour

### Requirement: Run outcomes
The system SHALL end a run as: success → "needs review" (session recorded, "Task ready for review" notification, or "Task answered" for an Ask or Plan run); failed first run → off the queue into History as failed ("Task failed" notification); failed reply → back to "needs review" with a "Reply run failed" warning in its log; stopped → "interrupted" with its session kept. A failed run, first run or reply, SHALL send the "Task failed" notification.

#### Scenario: Successful run
- **WHEN** the CLI exits with a successful result
- **THEN** the task is waiting for review and its log records the run as finished with the result and token usage

#### Scenario: Failed first run
- **WHEN** a first run fails
- **THEN** the task leaves the queue and History shows it failed with the CLI's message

#### Scenario: Failed reply
- **WHEN** a reply's run fails
- **THEN** the task is back waiting for review, its log has "Reply run failed: <message>" and a "Task failed" notification is sent

#### Scenario: Run that did work then failed
- **WHEN** a run did real work and then exited with an error
- **THEN** it is recorded as failed, whatever its text says, not as a limit or logout

### Requirement: Run ends when the CLI exits
The system SHALL end a run when the CLI process exits, waiting at most 2 seconds more for its output, even if a background process the agent started still holds the output open.

#### Scenario: Agent left a dev server running
- **WHEN** the CLI exits while a process it started keeps stdout open
- **THEN** the run still ends and the task goes to review

### Requirement: CLI that cannot start
The system SHALL keep a task pending (files and session kept) when its CLI could not be started, log "Not started: <reason> It stays in the queue and tries again.", and retry after 1 minute, doubling per failure up to 5 minutes; a missing CLI command blocks that account, a missing folder or failed SSH connection marks the repo unreachable.

#### Scenario: CLI command not found
- **WHEN** the account's CLI binary is missing
- **THEN** the task stays pending with "Can't start <account>'s CLI: Command not found: <cmd>. Trying again at <time>."

#### Scenario: Repo folder gone
- **WHEN** the repo folder no longer exists at start
- **THEN** the message names the folder ("Folder not found: <path>") and the task waits as for an unreachable repo

### Requirement: Task that could not be set up
The system SHALL keep a task pending when its run could not be set up before the CLI started (for example its attached files could not be prepared), block that task alone for 1 minute, doubling per failure in a row up to 5 minutes, with the waiting note "Couldn't start: <reason> Trying again at <time>.", and clear the block once one of its runs starts. A task left with nothing to send fails instead (`prompt-assembly` › Deleted prompts are never sent).

#### Scenario: Files could not be copied
- **WHEN** a task's attachments cannot be prepared as its run starts
- **THEN** the task stays pending with "Couldn't start: <reason> Trying again at <time>." and other tasks keep starting

### Requirement: Only the task as it is now is started
The system SHALL check, as it starts a task, that the task is still queued as it was when the scheduler picked it; a task cancelled, replaced, or whose queued reply was cancelled or changed meanwhile SHALL NOT be started, and its repos SHALL be free for the next pass.

#### Scenario: Queued reply cancelled while being scheduled
- **WHEN** a task's queued reply is cancelled just as the scheduler picks it
- **THEN** the reply is not run and the task stays as it is now

### Requirement: Cancel a running task
The system SHALL stop a running task on Cancel by sending SIGINT, then SIGTERM after 5 s, then SIGKILL after 10 s, on macOS to the CLI and every process it started that is still in its process group (on Windows: asking the process tree to close, then forcing it), mark it "interrupted" with "Stopped by you. Retry or discard it.", keep its session for replies, and close any tool call left open as stopped.

#### Scenario: Stop mid tool call
- **WHEN** a task is cancelled while a tool call is open
- **THEN** that call shows as stopped (no spinner) and the task is interrupted

#### Scenario: Dev server started by the agent
- **WHEN** the agent started a dev server in the background and the user cancels the task
- **THEN** the dev server ends together with the CLI

#### Scenario: Remote run
- **WHEN** a run on an SSH host is cancelled
- **THEN** the CLI process on that host is signalled (as defined in `remote-repos`)

### Requirement: Tasks running at shutdown come back interrupted
The system SHALL mark tasks this platform was running when the server stopped as "interrupted" on the next start with "The server stopped while this task was running. Retry it or discard it.", and SHALL leave tasks another platform runs (shared data folder) untouched.

#### Scenario: App killed mid-run
- **WHEN** the app restarts after quitting during a run
- **THEN** the task is interrupted and the repo is left as it is

#### Scenario: Task running on the other computer
- **GIVEN** a data folder shared with a PC whose task is running
- **WHEN** the Mac starts
- **THEN** that task stays running

### Requirement: Restart for update resumes runs
The system SHALL put tasks stopped by "Update and restart" back to pending on the next start and run them again (a reply resumes its session with the same reply; a first run starts over in a new session).

#### Scenario: Update during a run
- **WHEN** the app restarts for an update while a task runs
- **THEN** after restart the task runs again and the log says it was restarted for an update

### Requirement: Nothing starts while quitting
The system SHALL start no new run once the app is quitting, stop the runs in progress, and put a task that was still being set up back to pending without starting its CLI.

#### Scenario: Quit with a backlog
- **WHEN** the app quits with tasks pending
- **THEN** no CLI is left running and the pending tasks stay in the queue

### Requirement: Unrecorded run end
The system SHALL mark a task "interrupted" when its run ended but the end could not be written to the queue, so a task never stays "running" with no process attached.

#### Scenario: Queue file locked at run end
- **WHEN** writing the queue fails as a run ends
- **THEN** the task ends up interrupted with "The run ended but couldn't be recorded"

### Requirement: Scheduler recovers from errors
The system SHALL retry a scheduling pass that failed while tasks are pending, after 5 seconds doubling up to 60 seconds, so a pending task still starts with nothing else waking the queue.

#### Scenario: Queue briefly unreadable
- **WHEN** the queue file cannot be read during one pass
- **THEN** the pending task still starts on a later pass

### Requirement: Full-screen output
The system SHALL offer a "Full screen" button on a task's output (in the task detail and in History) that shows the output filling the window, still streaming, with its "Full view" and "Raw output" switches. An "Exit full screen" button there or Esc SHALL return to the normal pane. Full screen SHALL not be remembered across tasks or reloads.

#### Scenario: Open full screen
- **WHEN** the user clicks "Full screen" on a task's output
- **THEN** the output fills the window and the scroll stays where the user was reading

#### Scenario: Output keeps streaming
- **WHEN** the output is full screen and the task is running
- **THEN** new replies and tool calls appear in it as they do in the pane

#### Scenario: Exit with Esc
- **WHEN** the output is full screen and the user presses Esc
- **THEN** the output returns to the detail pane

#### Scenario: Not remembered
- **WHEN** the user leaves a task's output full screen and opens another task
- **THEN** the other task's output shows in the normal pane

### Requirement: Background tasks list
The system SHALL show, in a task's live output under the working row, a "Background tasks" list with one row per task the Claude CLI said it runs in the background (a subagent or a command): its name, its kind ("Agent" or "Command"), its state (running, done, failed, stopped), how long it ran, and for a subagent its latest step (the tool it last used, its tokens and tool calls so far). The list SHALL NOT be shown when there are none.

#### Scenario: Three subagents in the background
- **WHEN** the Claude CLI reports three backgrounded subagents
- **THEN** the list shows three rows, each with its name, "Agent", running, and its elapsed time, and the working row still says "Waiting on 3 background tasks: <names>"

#### Scenario: Progress of a subagent
- **WHEN** the CLI reports that a backgrounded subagent last used Grep, with 12,400 tokens and 7 tool calls
- **THEN** its row shows Grep as its latest step with those counts

#### Scenario: Task that never went to the background
- **WHEN** the CLI runs a subagent in the foreground only
- **THEN** it is not in the list (it is shown as its open tool call)

#### Scenario: Cursor run
- **WHEN** a Cursor Agent run is in progress
- **THEN** no background tasks list is shown

### Requirement: Open a background task
The system SHALL open a background task when its row is clicked, showing its name, kind, state, time and counts, then the subagent's messages and tool calls in order (compact rows openable like the main output's), appending live while it runs, and its final summary once it ends. A command SHALL show its command and how it ended. These SHALL NOT appear in the task's main output.

#### Scenario: Watching a subagent
- **WHEN** the user clicks a running subagent's row
- **THEN** its messages and tool calls so far are shown, and new ones appear as the subagent makes them

#### Scenario: Subagent finished
- **WHEN** an opened subagent ends with a summary
- **THEN** its state changes to done (or failed or stopped) and the summary is shown

#### Scenario: Activity from before it was backgrounded
- **WHEN** a subagent started in the foreground and was then moved to the background
- **THEN** opening it shows what it did before the move as well

#### Scenario: Main output unchanged
- **WHEN** a background subagent makes tool calls
- **THEN** they do not appear in the task's main output

### Requirement: Finished background tasks kept until the next prompt
The system SHALL keep a background task in the list after it ends, with its end state, until the task's next prompt (a reply) starts; a background task still running when the run ends SHALL be shown as stopped. A task view opened after a server restart SHALL show no background tasks.

#### Scenario: One of three finishes
- **WHEN** one of three background subagents completes
- **THEN** it stays in the list marked done and the working row says "Waiting on 2 background tasks: <names>"

#### Scenario: Run ends with a task still running
- **WHEN** the CLI exits while a background command is still listed as running
- **THEN** it is shown as stopped

#### Scenario: Reply starts
- **WHEN** a reply's run starts on the task
- **THEN** the previous run's background tasks are cleared from the list

### Requirement: Background task activity bounded
The system SHALL keep at most 300 messages and tool calls per background task, dropping the oldest first, and SHALL count a background task's activity toward the task's live output bound (`Live output bounded`).

#### Scenario: Very busy subagent
- **WHEN** a background subagent makes more than 300 tool calls
- **THEN** its view shows the newest 300 and says earlier ones were dropped

### Requirement: Pause the queue
The system SHALL let you pause the whole queue. While it is paused no queued task, reply or fallback SHALL start, and every task running on this computer SHALL be stopped (as Cancel a running task stops it) and put back to pending in its place, its live output so far kept and its log saying "Paused with the queue: it runs again when you resume it."

#### Scenario: Pause with two tasks running
- **GIVEN** two tasks are running and three are pending
- **WHEN** the queue is paused
- **THEN** both CLIs are stopped, both tasks are pending again with their output still shown, and nothing starts

#### Scenario: Queueing while paused
- **WHEN** a task is queued while the queue is paused
- **THEN** it is pending with the waiting note "Queue paused. Resume it to start tasks." and does not start

### Requirement: Resume the queue
The system SHALL start the queue again on resume: the tasks the pause stopped run again like tasks restarted for an update (a reply resumes its session with the same reply; a first run starts over in a new session), and pending tasks start in queue order as before.

#### Scenario: Resume after a reply was stopped
- **GIVEN** a paused queue whose first pending task was stopped mid-reply
- **WHEN** the queue is resumed
- **THEN** that task resumes its session with the same reply and the scheduler starts tasks again in queue order

### Requirement: The pause is saved
The system SHALL save the pause in the queue file, so it holds after a restart and on every computer sharing the data folder, each stopping its own runs once it sees it.

#### Scenario: Restart while paused
- **WHEN** the app restarts while the queue is paused
- **THEN** the queue is still paused and nothing starts

### Requirement: Copy a reply
Right-clicking an agent reply in a task's output (in the task detail, History and a background task's view, full
screen or not) SHALL open a menu offering "Copy". Copy SHALL put on the clipboard the text the user has selected
inside that reply, or, when nothing inside it is selected, the whole reply as the agent wrote it (its markdown).
Right-clicking elsewhere in the output SHALL keep the normal behaviour.

#### Scenario: Copy a whole reply
- **WHEN** the user right-clicks a reply with nothing selected and chooses Copy
- **THEN** the reply's full text, as markdown, is on the clipboard

#### Scenario: Copy a selection
- **WHEN** the user selects part of a reply, right-clicks it and chooses Copy
- **THEN** only the selected text is on the clipboard

#### Scenario: Elsewhere in the output
- **WHEN** the user right-clicks a tool call or their own message
- **THEN** no reply menu opens

### Requirement: Antigravity arguments
The system SHALL run the Antigravity CLI (Gemini) in the repository folder as `--input-format stream-json --output-format stream-json`, then the mode flags (Ask and Plan: `--mode plan`; otherwise the Settings permission mode: `--mode auto`, `--mode accept-edits` or `--dangerously-skip-permissions`), the Settings `--model` when set, `--conversation <session id>` for a reply and one `--add-dir` per extra folder.

#### Scenario: Plain task
- **WHEN** a task with no files runs on a Gemini account with Settings' default permission mode
- **THEN** the arguments are `--input-format stream-json --output-format stream-json --mode auto`

#### Scenario: Reply
- **WHEN** a reply runs on the Gemini session `conv-1`
- **THEN** `--conversation conv-1` is sent

### Requirement: Antigravity prompt on standard input
The system SHALL send the Antigravity CLI the prompt as the content of one stream-json user message (`{"event":"user","message":{"content":"<prompt>"}}`) on standard input, then close standard input.

#### Scenario: Prompt arrives whole
- **WHEN** a task runs on a Gemini account
- **THEN** the CLI reads exactly one user message on standard input whose content is the assembled prompt

### Requirement: Antigravity run ends with its result
The system SHALL read the Antigravity run's session id from its `init` event, its text and tool steps from its `step_update` events, and its outcome and token usage from its `result` event. A tool step that ends as `DONE` or `ERROR` SHALL end its tool call, failed when the step carries an error. A run whose result has arrived but whose CLI is still running five seconds later SHALL be stopped, and its outcome SHALL be the result's.

#### Scenario: CLI lingers after its result
- **WHEN** the CLI prints a successful result and keeps running
- **THEN** it is stopped after five seconds and the task finishes

#### Scenario: A denied tool step
- **WHEN** a tool step ends with state `ERROR` and the error "user denied permission to run command"
- **THEN** its tool call ends as failed with that error

### Requirement: Antigravity denied actions fail an empty run
The system SHALL fail an Antigravity task whose result lists denied actions (`denied_actions`) and that has no agent reply, even when the result's status is success. It SHALL name the denied actions. Outside Ask and Plan it SHALL point to the skip-permissions mode in Settings; in Ask and Plan, which always run in plan mode, it SHALL say Gemini can't run commands there and a normal task can. It SHALL NOT suggest the CLI's allow rules (prefix-only: `command(ls)` also runs `ls && touch x`).

#### Scenario: Only denied actions, no reply
- **WHEN** the CLI's result has status `SUCCESS`, an empty response and `denied_actions` naming `command`, and the agent wrote no text
- **THEN** the task fails with a message naming `command` and pointing to skip-permissions in Settings, not "Finished"

#### Scenario: Denied in Ask
- **WHEN** the same happens in an Ask task
- **THEN** the message says commands need a normal task, and suggests neither Settings nor an allow rule

#### Scenario: A reply despite a denial
- **WHEN** the result lists a denied action but the agent replied
- **THEN** the task finishes with that reply

### Requirement: The server cleans up however it stops
The server SHALL stop its runs, repo scripts and logins (the same cleanup as quitting) when it is interrupted, when its terminal closes, and when it hits an unexpected error, which it SHALL write to its log before stopping.

#### Scenario: Terminal closed
- **WHEN** the server runs from `npm run dev` with a task running and the user closes that terminal
- **THEN** the task's CLI is stopped and the task comes back interrupted on the next start

#### Scenario: Unexpected error
- **WHEN** the server hits an error nothing handles while a repo script runs
- **THEN** the error is logged, the script is stopped and the server exits

### Requirement: Long-run check
The system SHALL ask, once a run has gone 20 minutes, whether to keep it running or pause it so the next task can start: the task is marked as asking (on every page and machine sharing the data folder) and a "Task still running" notification is sent. With no answer the run goes on. Keeping it running SHALL clear the question until another 20 minutes of the same run have passed; pausing it pauses the task (see Pause one task). The question SHALL go when the run ends or the app restarts.

#### Scenario: A run passes 20 minutes
- **WHEN** a task's run has gone 20 minutes
- **THEN** the task asks to keep running or pause, and a "Task still running" notification is sent

#### Scenario: Keep running
- **GIVEN** a task asking after 20 minutes
- **WHEN** you choose to keep it running
- **THEN** the question goes away, the run goes on, and it asks again 20 minutes later

#### Scenario: The run ends before you answer
- **WHEN** a task asking after 20 minutes finishes its run
- **THEN** the question goes away and the run ends as usual

### Requirement: Pause one task
The system SHALL let you pause a single running or pending task. A running task SHALL be stopped and put back to pending in its place as Pause the queue does (its live output so far kept), its log saying "Paused by you: it runs again when you resume it." A paused task SHALL not start until resumed, and the rest of the queue SHALL go on.

#### Scenario: Pause after 20 minutes
- **GIVEN** a task asking after 20 minutes and another task waiting for a free slot
- **WHEN** you choose to pause it
- **THEN** its run stops, it is pending with "Paused by you. Resume it to run it again.", and the other task starts

### Requirement: Resume a paused task
The system SHALL start a paused task again when you resume it, in its place in the queue, as a task the queue pause stopped runs again (a reply resumes its session with the same reply; a first run starts over in a new session).

#### Scenario: Resume
- **GIVEN** a task you paused mid-run
- **WHEN** you resume it and a slot is free
- **THEN** it runs again and its output adds to what was shown before

### Requirement: Each run's changes recorded
The system SHALL record, for every run of a task with a repository, what changed in the main repo's checkout between the moment before the CLI starts and the run's end, however it ended (finished, stopped, paused, a limit, a failure), before another task may start in that repo. Committed, uncommitted and new untracked files SHALL count alike.

#### Scenario: Uncommitted edits from before
- **GIVEN** a repo where `notes.md` has uncommitted edits
- **WHEN** a task runs there and adds `a.ts`
- **THEN** the run's recorded changes hold `a.ts` and not `notes.md`

### Requirement: Pulled commits are not a run's changes
Commits dated before the run started that the run only brought in (a pull, a branch switch) SHALL NOT count as its changes.

#### Scenario: The run pulls first
- **WHEN** a run pulls a commit made earlier by someone else and then changes `a.ts`
- **THEN** its recorded changes hold only `a.ts`

### Requirement: Recording never holds up a run
Recording a run's changes SHALL NOT fail the run or delay its start or its end by more than 30 seconds each. A run cut off by the app's own exit SHALL be recorded at the next start.

#### Scenario: The app crashed
- **WHEN** the app starts after a crash that cut off a run
- **THEN** what that run changed is recorded before anything runs in its repo again
