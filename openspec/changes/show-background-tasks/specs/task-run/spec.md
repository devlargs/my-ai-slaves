## ADDED Requirements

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
