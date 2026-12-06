## MODIFIED Requirements

### Requirement: Refused while a task runs there
Every graph action SHALL be refused with HTTP 409 "A task is running in this repo. Wait for it to finish first." while a
task is running in that repository (as its main repo or one of its other repos), and the repository SHALL be left
unchanged. The one exception is deleting a local branch that isn't checked out: it touches neither HEAD, the index nor
the working tree the task uses, so it SHALL run even while a task is running there.

#### Scenario: Undo during a task
- **WHEN** a task is running in the repo and the user clicks Undo
- **THEN** the server answers 409 and a red alert shows the message
- **AND** HEAD does not move

#### Scenario: Deleting another branch during a task
- **WHEN** a task is running in the repo and the user deletes a local branch that isn't checked out
- **THEN** the branch is deleted and the task keeps running untouched

#### Scenario: Deleting a remote branch during a task
- **WHEN** a task is running in the repo and the user deletes a branch on the remote
- **THEN** the server answers 409 and the remote branch stays
