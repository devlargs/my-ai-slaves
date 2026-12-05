## MODIFIED Requirements

### Requirement: Edit a task as a draft
A queue row's Edit button SHALL be offered for a pending, running or interrupted task with no replies and no queued reply; a needs-review task's row SHALL NOT offer it. Editing SHALL stop a running task first, record the task as discarded (its record stays in History), and put a new draft in its place with the same message, repos, prompts, files, account, model, effort, mode, skills and issue source, opened in the composer. The repo SHALL be left as it is.

#### Scenario: Editing a running task
- **WHEN** you click Edit on a running task
- **THEN** its run is stopped, a draft with its message takes its place in the queue and opens in the composer
- **AND** History lists the old task as discarded with "Stopped and taken back to the composer to edit"

#### Scenario: A task waiting for review
- **WHEN** a needs-review task with no replies is listed
- **THEN** its row offers no Edit button

#### Scenario: A task with replies
- **WHEN** `POST /api/tasks/:id/edit` is called for a task that has a reply
- **THEN** it answers 409 "This task already has replies. Reply to it instead, or discard it."

#### Scenario: Still stopping
- **WHEN** Edit is called while the task's stopped run has not ended yet
- **THEN** it answers 409 "The task is still stopping. Try again in a moment."

#### Scenario: Editing a draft
- **WHEN** Edit is called on a draft
- **THEN** the same draft is returned unchanged
