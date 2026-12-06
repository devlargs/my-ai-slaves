## ADDED Requirements

### Requirement: Pin a review task
A needs-review task's queue row and task view SHALL offer Pin, which pins the task (`POST /api/tasks/:id/pin` with `pinned: true`); a pinned task's row and view SHALL offer Unpin in its place. Pinning a task that is not needs-review SHALL be refused with 409 "Only a task waiting for review can be pinned."; unpinning SHALL be allowed in any state. A pinned row SHALL show a pin mark. The pin SHALL be kept on the task in the queue file, so it survives restarts.

#### Scenario: Pinning a review task
- **GIVEN** a needs-review task
- **WHEN** you press Pin on its row
- **THEN** it is pinned, its row shows a pin mark and offers Unpin

#### Scenario: Pinning a pending task
- **WHEN** `POST /api/tasks/:id/pin` with `pinned: true` names a pending task
- **THEN** it answers 409 "Only a task waiting for review can be pinned." and nothing changes

### Requirement: A pinned task is locked
While a task is pinned the system SHALL refuse to edit it as a draft, discard it, mark it finished, retry it or reply to it, each with 409 "This task is pinned. Unpin it first.", and the page SHALL NOT offer those actions (no Edit, Discard, Mark as finished, Retry or reply box). Its output, diff and history SHALL stay readable. After Unpin every action its status allows SHALL be offered again.

#### Scenario: Discarding a pinned task
- **GIVEN** a pinned task
- **WHEN** `POST /api/tasks/:id/discard` is called with the confirmation
- **THEN** it answers 409 "This task is pinned. Unpin it first." and the task stays on the queue

#### Scenario: A pinned task's actions
- **GIVEN** a pinned needs-review task
- **THEN** its row offers only Unpin, and its task view shows no reply box and no Mark as finished or Discard button

#### Scenario: Unpinning
- **WHEN** you unpin the task
- **THEN** its row offers Pin, Mark as finished and Discard again and its view shows the reply box

## MODIFIED Requirements

### Requirement: Queue grouped by status
The Queue list SHALL show pinned tasks first, then running tasks, then pending, then needs-review, then every other status (interrupted, drafts), each group in queue order. The grouping SHALL only change the view: the stored order and which task runs next SHALL NOT change.

#### Scenario: A pending task above a review task
- **GIVEN** the stored order is [needs-review A, pending B, running C, draft D]
- **WHEN** the Queue page shows the list
- **THEN** the rows read C, B, A, D
- **AND** the stored queue order is still A, B, C, D

#### Scenario: A pinned task is listed first
- **GIVEN** the stored order is [running A, needs-review B, pinned needs-review C]
- **WHEN** the Queue page shows the list
- **THEN** the rows read C, A, B

### Requirement: Row actions by status
A queue row SHALL offer only the actions its status allows: Edit (see above), Stop for running, cancel the queued reply for pending with a queued reply (`task-review` › Cancel a queued reply), Retry for interrupted, Pin for needs-review, Mark as finished for needs-review and interrupted, and Discard (after a confirmation) for every status. A pinned task's row SHALL offer only Unpin (see A pinned task is locked).

#### Scenario: A pending task's row
- **WHEN** a pending task with no queued reply is listed
- **THEN** its row offers Edit and Discard only

#### Scenario: A review task's row
- **WHEN** a needs-review task that isn't pinned is listed
- **THEN** its row offers Pin, Mark as finished and Discard
