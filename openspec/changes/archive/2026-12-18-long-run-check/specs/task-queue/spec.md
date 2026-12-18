## ADDED Requirements

### Requirement: Long-run question in the task view
The task view SHALL show, above the live output of a task asking after 20 minutes (`task-run` › Long-run check), the question "Still running after <time>. Keep it going, or pause it so the next task can start?" with "Keep running" and "Pause and run next", inline (no toast or banner elsewhere). The buttons SHALL be disabled while their request is in flight, and a failed request SHALL keep the question and show the error under it. A task you paused SHALL show "Resume" in its view.

#### Scenario: Asking task
- **GIVEN** a task asking after 20 minutes
- **WHEN** you open it
- **THEN** its view shows the question with "Keep running" and "Pause and run next"

#### Scenario: Paused task
- **WHEN** you open a task you paused
- **THEN** its view offers "Resume"

## MODIFIED Requirements

### Requirement: Row actions by status
A queue row SHALL offer only what its status allows: Edit (see above), Stop for running, Resume for a task you paused, cancel a queued or waiting reply (`task-review` › Cancel a queued reply), Retry for interrupted, Pin for needs-review, Mark as finished for needs-review and interrupted, and Discard (after a confirmation) for all. A pinned row SHALL offer only Unpin, plus Stop and cancel the queued reply when its status allows (see A pinned task is locked).

#### Scenario: A pending task's row
- **WHEN** a pending task with no queued reply is listed
- **THEN** its row offers Edit and Discard only

#### Scenario: A review task's row
- **WHEN** a needs-review task that isn't pinned is listed
- **THEN** its row offers Pin, Mark as finished and Discard

#### Scenario: A pinned task running a reply
- **GIVEN** a pinned task running a reply
- **THEN** its row offers Unpin and Stop

#### Scenario: A paused task's row
- **WHEN** a task you paused is listed
- **THEN** its row offers Resume, Edit and Discard
