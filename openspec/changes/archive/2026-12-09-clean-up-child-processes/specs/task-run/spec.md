## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: The server cleans up however it stops
The server SHALL stop its runs, repo scripts and logins (the same cleanup as quitting) when it is interrupted, when its terminal closes, and when it hits an unexpected error, which it SHALL write to its log before stopping.

#### Scenario: Terminal closed
- **WHEN** the server runs from `npm run dev` with a task running and the user closes that terminal
- **THEN** the task's CLI is stopped and the task comes back interrupted on the next start

#### Scenario: Unexpected error
- **WHEN** the server hits an error nothing handles while a repo script runs
- **THEN** the error is logged, the script is stopped and the server exits
