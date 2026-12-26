## MODIFIED Requirements

### Requirement: Diff of an ended task
History's Diff tab SHALL show what the task's own prompts changed, as the queue's diff does (`task-review`), including its older fallback for a task without recorded runs. A task that never ran SHALL answer 409 "This task never ran, so there is nothing to diff.". Unlike the queue, History SHALL offer the Diff tab for every task with a repository, Ask and Plan tasks included, and disable it only for a task with no repository.

#### Scenario: A Plan task in History
- **WHEN** an ended Plan task with a repository is opened in History
- **THEN** its Diff tab is enabled

#### Scenario: Diff after finishing
- **GIVEN** a finished task that changed `a.ts`, and later commits in the repo
- **WHEN** its Diff tab opens in History
- **THEN** it shows `a.ts` only
