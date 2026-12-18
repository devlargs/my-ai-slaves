## MODIFIED Requirements

### Requirement: Task facts table
The open task view SHALL show the task's facts under its title as a two-column table: one row per fact, the label in a narrow left column and the value in the right column. The facts, in order: repo, also (other repos), account, override, model, effort, mode (unless auto), started on (the checkout), old branch (with no checkout), from (the issue, as a link), id. Model and effort SHALL always have a row; any other fact only when set. The table SHALL keep its two columns on every window width.

#### Scenario: Facts of a task with an override
- **GIVEN** a task with repo "my-ai-slaves", account "personal_claude" and an account override "work"
- **WHEN** its task view is open
- **THEN** the facts under the title show a table with a "repo" row, an "account" row and an "override" row, each label beside its value

#### Scenario: A fact that is not set
- **GIVEN** a task with no account override and no issue source
- **WHEN** its task view is open
- **THEN** the table has no "override" or "from" row

## ADDED Requirements

### Requirement: Task facts show the model and effort that ran
The "model" fact SHALL be the model the CLI reported when the task's latest run started; before any run reported one it SHALL be the task's picked model, else "default". The "effort" fact SHALL be the task's picked effort, else "default".

#### Scenario: The model that ran
- **GIVEN** a task that picked model "opus" and effort "high", whose latest run reported model "claude-opus-5-5"
- **WHEN** its task view is open
- **THEN** the "model" row shows "claude-opus-5-5" and the "effort" row shows "high"

#### Scenario: Nothing picked and nothing run yet
- **GIVEN** a pending task with no model and no effort picked
- **WHEN** its task view is open
- **THEN** the "model" row and the "effort" row each show "default"
