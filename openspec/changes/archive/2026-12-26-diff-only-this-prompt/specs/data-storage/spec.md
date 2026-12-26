## ADDED Requirements

### Requirement: Recorded diffs
The system SHALL keep what a task's runs changed (`task-run` › Each run's changes recorded) in `diffs/<task id>.json`, created only once a run of that task is recorded and kept when the task moves to History. A run that changed nothing SHALL be kept only while its prompt has no other recorded run.

#### Scenario: A task's first run ends
- **WHEN** the first run of `task_0001_add-a-greeting` ends
- **THEN** `diffs/task_0001_add-a-greeting.json` holds that run's patch
