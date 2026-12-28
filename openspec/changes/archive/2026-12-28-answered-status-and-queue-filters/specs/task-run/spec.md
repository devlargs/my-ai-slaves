## MODIFIED Requirements

### Requirement: Run outcomes
The system SHALL end a run as: success → "needs review" (session recorded, "Task ready for review" notification, or "Task answered" for an Ask or Plan run); failed first run → off the queue into History as failed ("Task failed" notification); failed reply → back to "needs review" with a "Reply run failed" warning in its log; stopped → "interrupted" with its session kept. A failed run, first run or reply, SHALL send the "Task failed" notification.

#### Scenario: Successful run
- **WHEN** the CLI exits with a successful result
- **THEN** the task is waiting for review and its log records the run as finished with the result and token usage

#### Scenario: Failed first run
- **WHEN** a first run fails
- **THEN** the task leaves the queue and History shows it failed with the CLI's message

#### Scenario: Failed reply
- **WHEN** a reply's run fails
- **THEN** the task is back waiting for review, its log has "Reply run failed: <message>" and a "Task failed" notification is sent

#### Scenario: Run that did work then failed
- **WHEN** a run did real work and then exited with an error
- **THEN** it is recorded as failed, whatever its text says, not as a limit or logout
