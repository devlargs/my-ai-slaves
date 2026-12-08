## ADDED Requirements

### Requirement: Pause queue button
The Queue panel header SHALL show a "Pause queue" button next to the task count that pauses the queue (`task-run` › Pause the queue). While the queue is paused the button SHALL read "Resume queue" and resume it, and the header SHALL mark the queue as paused. The button SHALL be disabled while its request is in flight, and a failed request SHALL leave the state as it was and show the error.

#### Scenario: Pausing from the header
- **WHEN** you click "Pause queue"
- **THEN** the queue is paused, the running tasks show as pending with their output kept, and the button reads "Resume queue"

#### Scenario: Resuming from the header
- **WHEN** you click "Resume queue"
- **THEN** the queue runs again and the button reads "Pause queue"
