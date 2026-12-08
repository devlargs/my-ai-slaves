## ADDED Requirements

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
The system SHALL read the Antigravity run's session id from its `init` event, its text and tool steps from its `step_update` events, and its outcome and token usage from its `result` event. A run whose result has arrived but whose CLI is still running five seconds later SHALL be stopped, and its outcome SHALL be the result's.

#### Scenario: CLI lingers after its result
- **WHEN** the CLI prints a successful result and keeps running
- **THEN** it is stopped after five seconds and the task finishes

## MODIFIED Requirements

### Requirement: Prompt sent on standard input
The system SHALL send the assembled prompt (as defined in `prompt-assembly`) to every CLI on standard input, never as a command-line argument, and SHALL spawn the CLI with an argument array, without a shell and with no visible window on Windows.

#### Scenario: Long prompt on Windows
- **WHEN** a task's prompt is longer than Windows' command-line limit
- **THEN** it still reaches the CLI in full
