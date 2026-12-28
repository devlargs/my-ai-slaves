## MODIFIED Requirements

### Requirement: Composer picks after queueing
After a task is queued or saved as a draft, the composer SHALL clear the message, files and bound saved prompts, re-tick each repo's default prompts, reset the mode to Auto and reset the model and effort to their defaults ("Default model", "Default effort"), while keeping the picked repo and account for the next task. This is the one home of the composer's state after queueing; `task-modes` and `repo-prompts` refer to it.

#### Scenario: Next task after queueing
- **GIVEN** you queued a Plan task with model Opus and effort High
- **WHEN** the composer resets
- **THEN** its mode is Auto, its model is "Default model", its effort is "Default effort" and its message box is empty

#### Scenario: Restart after queueing
- **GIVEN** you queued a task with model Opus
- **WHEN** you restart the app
- **THEN** the Model picker shows "Default model"

#### Scenario: Queueing fails
- **WHEN** you queue a task with model Opus and the request is refused
- **THEN** the message and the Opus pick stay in the composer

#### Scenario: Repo prompts reset
- **WHEN** you untick default "Repo rules", tick "Frontend" and queue the task
- **THEN** the composer goes back to "Repo rules" ticked and "Frontend" unticked
