## MODIFIED Requirements

### Requirement: Antigravity run ends with its result
The system SHALL read the Antigravity run's session id from its `init` event, its text and tool steps from its `step_update` events, and its outcome and token usage from its `result` event. A tool step that ends as `DONE` or `ERROR` SHALL end its tool call, failed when the step carries an error. A run whose result has arrived but whose CLI is still running five seconds later SHALL be stopped, and its outcome SHALL be the result's.

#### Scenario: CLI lingers after its result
- **WHEN** the CLI prints a successful result and keeps running
- **THEN** it is stopped after five seconds and the task finishes

#### Scenario: A denied tool step
- **WHEN** a tool step ends with state `ERROR` and the error "user denied permission to run command"
- **THEN** its tool call ends as failed with that error

## ADDED Requirements

### Requirement: Antigravity denied actions fail an empty run
The system SHALL fail an Antigravity task whose result lists denied actions (`denied_actions`, reported when headless mode can't ask for a permission) and that has no agent reply, even when the result's status is success. The failure SHALL name the denied actions and say how to allow them: an allow rule under `permissions.allow` in the CLI's settings file, or, outside Ask and Plan (which always run in plan mode), the skip-permissions mode in Settings.

#### Scenario: Only denied actions, no reply
- **WHEN** the CLI's result has status `SUCCESS`, an empty response and `denied_actions` naming `command`, and the agent wrote no text
- **THEN** the task fails with a message naming `command` and how to allow it, not "Finished"

#### Scenario: Denied in Ask
- **WHEN** the same happens in an Ask task
- **THEN** the message points to an allow rule only, since the Settings permission mode doesn't apply to Ask

#### Scenario: A reply despite a denial
- **WHEN** the result lists a denied action but the agent replied
- **THEN** the task finishes with that reply
