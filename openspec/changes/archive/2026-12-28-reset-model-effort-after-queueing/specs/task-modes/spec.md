## MODIFIED Requirements

### Requirement: Composer pickers remembered
The composer's model and effort picks SHALL be remembered in this browser, across restarts, until a task is queued; its Mode picker SHALL start on Auto for every new task and SHALL NOT be remembered; opening a draft SHALL show the draft's own picks. What changes after queueing is `task-queue` › Composer picks after queueing.

#### Scenario: Restart
- **WHEN** the user picks Opus and Plan, then restarts the app without queueing
- **THEN** the Model picker shows Opus and the Mode picker shows Auto

#### Scenario: Opening a draft
- **WHEN** a draft saved with effort High is opened while the composer shows Low
- **THEN** the Effort picker shows High
