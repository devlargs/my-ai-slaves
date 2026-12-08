## MODIFIED Requirements

### Requirement: Pin a review task
A needs-review task's queue row and task view SHALL offer Pin, which pins the task (`POST /api/tasks/:id/pin` with `pinned: true`); a pinned task's row and view SHALL offer Unpin in its place. Pinning a task that is not needs-review SHALL be refused with 409 "Only a task waiting for review can be pinned."; unpinning SHALL be allowed in any state. A pinned row SHALL show the pin once: its Pin button stays in place, filled in coral, and pressing it unpins (no second pin mark beside the status). The pin SHALL be kept on the task in the queue file, so it survives restarts.

#### Scenario: Pinning a review task
- **GIVEN** a needs-review task
- **WHEN** you press Pin on its row
- **THEN** it is pinned, and its row shows a single filled pin that unpins it when pressed

#### Scenario: Pinning a pending task
- **WHEN** `POST /api/tasks/:id/pin` with `pinned: true` names a pending task
- **THEN** it answers 409 "Only a task waiting for review can be pinned." and nothing changes

