## MODIFIED Requirements

### Requirement: Task view
The queue's task view SHALL show the task's title, status, a Discard button while pending or running, a "Git graph" button (a menu of its repos for a cross-repo task) that opens the repo's commit graph, its repo, other repos, current account, override, model, effort, non-Auto mode, start checkout, GitHub issue link and id, a waiting note when it has one, what the CLI received (`prompt-assembly`), the Live, Diff and History tabs and its message (Task message in the task view).

#### Scenario: Opening a task from an issue
- **WHEN** a task queued from GitHub issue #12 is opened
- **THEN** its header shows "from Issue #12" linking to the issue

## ADDED Requirements

### Requirement: Task message in the task view
Until a task has a logged first run, its queue task view SHALL show the collapsible task message with its files. Once it has one, the view SHALL show the message only through what the CLI received ("View exact text") and SHALL list the task's files with what the CLI received.

#### Scenario: A task that hasn't run yet
- **WHEN** a pending task that never ran is opened
- **THEN** its view shows the collapsible task message with its files

#### Scenario: A task that has run
- **WHEN** a task whose first run was logged is opened
- **THEN** its view shows no separate task message panel, its "View exact text" shows the message as sent, and its files are listed with what the CLI received
