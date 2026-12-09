# Spec Delta

## ADDED Requirements

### Requirement: Task facts table
The open task view SHALL show the task's facts under its title as a two-column table: one row per fact, the label in a narrow left column and the value in the right column. The facts, in order, are repo, also (other repos), account, override, model, effort, mode (when not auto), started on (the recorded checkout), old branch (when there is no checkout), from (the issue, as a link) and id. A row SHALL appear only when its fact is set. The table SHALL keep its two columns on every window width.

#### Scenario: Facts of a task with an override
- **GIVEN** a task with repo "my-ai-slaves", account "personal_claude" and an account override "work"
- **WHEN** its task view is open
- **THEN** the facts under the title show a table with a "repo" row, an "account" row and an "override" row, each label beside its value

#### Scenario: A fact that is not set
- **GIVEN** a task with no model and no effort
- **WHEN** its task view is open
- **THEN** the table has no "model" or "effort" row

### Requirement: Long facts wrap in the task facts table
A value in the task facts table SHALL wrap onto more lines when it is longer than its column and SHALL NOT be cut off with an ellipsis, so its full text stays readable without sideways scrolling.

#### Scenario: A long id wraps
- **GIVEN** a task whose id is longer than the width of its value column
- **WHEN** its task view is open in a 320 px wide window
- **THEN** the id wraps onto more lines and its full text is readable, with nothing cut off and no sideways scrolling
