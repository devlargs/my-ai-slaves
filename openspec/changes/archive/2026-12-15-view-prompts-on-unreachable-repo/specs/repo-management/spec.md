## MODIFIED Requirements

### Requirement: Unreachable repos are disabled and their tasks wait
An unreachable repo SHALL show a warning icon with the reason, "Tasks for it wait and start once it's back", a "Check again" button that re-checks at once, and its settings dimmed and locked except its repo prompts (see `repo-prompts`). Its queued tasks SHALL wait with the note "Unable to load <name> at this time (<reason>). Retrying automatically." instead of failing. The page SHALL refresh reachability every 30 seconds while the window is shown.

#### Scenario: Task for an unreachable repo
- **WHEN** a task is queued for an unreachable repo
- **THEN** it does not start and shows the "Retrying automatically" note

#### Scenario: Check again
- **WHEN** the user clicks Check again
- **THEN** the repo is re-checked at once and its card updates
