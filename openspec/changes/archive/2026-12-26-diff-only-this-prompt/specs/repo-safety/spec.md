## MODIFIED Requirements

### Requirement: Only read-only git on a task
For a task, the system SHALL run only read-only git: recording where the checkout is when the task starts (current branch or commit), and working out what changed since (see task-run and task-review). The snapshots a run's changes are worked out from SHALL be written outside the repository, leaving its `.git` folder (index, objects, refs) as it is. Older tasks with an `ai/...` branch from a previous version SHALL be diffed read-only.

#### Scenario: Recording the start
- **WHEN** a task's first run starts
- **THEN** the app reads HEAD and the current branch and changes nothing

#### Scenario: Legacy branch task
- **WHEN** a queued task from an older version has an `ai/<task>` branch
- **THEN** its diff is read from that branch without checking it out

#### Scenario: Recording a run's changes
- **WHEN** a run in a repo with uncommitted and untracked files is recorded
- **THEN** the repo's index and object folder are exactly as the agent left them
