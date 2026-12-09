## MODIFIED Requirements

### Requirement: Row actions by status
A queue row SHALL offer only the actions its status allows: Edit (see above), Stop for running, cancel the queued reply while a reply is queued or waiting (`task-review` › Cancel a queued reply), Retry for interrupted, Pin for needs-review, Mark as finished for needs-review and interrupted, and Discard (after a confirmation) for every status. A pinned task's row SHALL offer Unpin, and Stop and cancel the queued reply when its status allows them, and nothing else (see A pinned task is locked).

#### Scenario: A pending task's row
- **WHEN** a pending task with no queued reply is listed
- **THEN** its row offers Edit and Discard only

#### Scenario: A review task's row
- **WHEN** a needs-review task that isn't pinned is listed
- **THEN** its row offers Pin, Mark as finished and Discard

#### Scenario: A pinned task running a reply
- **GIVEN** a pinned task running a reply
- **THEN** its row offers Unpin and Stop

### Requirement: A pinned task is locked
While a task is pinned the system SHALL refuse to edit it as a draft, discard it, mark it finished or retry it, each with 409 "This task is pinned. Unpin it first.", and the page SHALL NOT offer those actions (no Edit, Discard, Mark as finished or Retry). A pinned task SHALL still take replies (`task-review` › Reply to a task on the queue) and stay pinned while they run and after. Its output, diff and history SHALL stay readable. After Unpin every action its status allows SHALL be offered again.

#### Scenario: Discarding a pinned task
- **GIVEN** a pinned task
- **WHEN** `POST /api/tasks/:id/discard` is called with the confirmation
- **THEN** it answers 409 "This task is pinned. Unpin it first." and the task stays on the queue

#### Scenario: A pinned task's actions
- **GIVEN** a pinned needs-review task
- **THEN** its row offers only Unpin, and its task view shows the reply box but no Mark as finished or Discard button

#### Scenario: Replying to a pinned task
- **GIVEN** a pinned needs-review task
- **WHEN** you send a reply
- **THEN** the task is pending with the reply queued, still pinned and listed first, and stays pinned once the reply has run

#### Scenario: Unpinning
- **WHEN** you unpin the task
- **THEN** its row offers Pin, Mark as finished and Discard again
