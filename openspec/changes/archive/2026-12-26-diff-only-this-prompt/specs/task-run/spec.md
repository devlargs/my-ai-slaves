## ADDED Requirements

### Requirement: Each run's changes recorded
The system SHALL record, for every run of a task with a repository, what changed in the main repo's checkout between the moment before the CLI starts and the run's end, however it ended (finished, stopped, paused, a limit, a failure), before another task may start in that repo. Committed, uncommitted and new untracked files SHALL count alike.

#### Scenario: Uncommitted edits from before
- **GIVEN** a repo where `notes.md` has uncommitted edits
- **WHEN** a task runs there and adds `a.ts`
- **THEN** the run's recorded changes hold `a.ts` and not `notes.md`

### Requirement: Pulled commits are not a run's changes
Commits dated before the run started that the run only brought in (a pull, a branch switch) SHALL NOT count as its changes.

#### Scenario: The run pulls first
- **WHEN** a run pulls a commit made earlier by someone else and then changes `a.ts`
- **THEN** its recorded changes hold only `a.ts`

### Requirement: Recording never holds up a run
Recording a run's changes SHALL NOT fail the run or delay its start or its end by more than 30 seconds each. A run cut off by the app's own exit SHALL be recorded at the next start.

#### Scenario: The app crashed
- **WHEN** the app starts after a crash that cut off a run
- **THEN** what that run changed is recorded before anything runs in its repo again
