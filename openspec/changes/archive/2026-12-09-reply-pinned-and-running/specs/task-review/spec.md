## MODIFIED Requirements

### Requirement: Reply to a task on the queue
The task view SHALL show a reply box for a task that is needs-review, interrupted with a session, pending or running. A reply (`POST /api/tasks/:id/reply`) to a needs-review or interrupted task SHALL put the task back to pending with the reply queued, record the reply in its activity, and run as a resumed session that sends only the reply(`prompt-assembly`). A pending or running task's reply waits (Reply while it runs). Empty: `prompt-assembly` › Empty message refused.

#### Scenario: Replying to a reviewed task
- **WHEN** you send "Also update the tests" to a needs-review task
- **THEN** the task is pending with "Reply queued: Also update the tests" on its row
- **AND** its next run resumes the recorded session with only that reply

#### Scenario: Replying to a pending task
- **WHEN** a reply is posted for a pending task
- **THEN** it is kept as the task's waiting reply and the task stays pending

#### Scenario: Replying to a stopped task that never got a session
- **WHEN** a reply is posted for an interrupted task with no recorded session
- **THEN** it answers 409 "You can reply to a task once it's waiting for review or was stopped after its session started."

### Requirement: Only one reply at a time
The system SHALL refuse with 409 a second reply sent while the first one is still queued or waiting (Reply while it runs), so a queued reply is never overwritten.

#### Scenario: Two quick replies
- **WHEN** two replies are posted for the same needs-review task one right after the other
- **THEN** the first is queued and the second answers 409

#### Scenario: A second reply to a running task
- **GIVEN** a running task with a waiting reply
- **WHEN** another reply is posted for it
- **THEN** it answers 409 and the waiting reply is kept

### Requirement: Cancel a queued reply
Cancelling a pending task whose reply is queued and whose session is recorded SHALL drop that reply, put the task back to needs-review with its earlier work, and record it as cancelled ("Queued reply cancelled."). It SHALL NOT remove the task from the queue. Cancelling a waiting reply SHALL drop only that reply and leave the task's status and run as they are. This is the one home of this rule.

#### Scenario: Taking back a reply
- **WHEN** you click "Cancel the queued reply" on a task's row
- **THEN** the task is needs-review again and the reply is not sent

#### Scenario: Taking back a reply to a running task
- **GIVEN** a running task with a waiting reply
- **WHEN** you click "Cancel the queued reply" on its row (`POST /api/tasks/:id/cancel-reply`)
- **THEN** the reply is dropped and the task keeps running

## ADDED Requirements

### Requirement: Reply while it runs
A reply to a pending or running task SHALL be kept on the task as its waiting reply, shown on its row as "Reply queued: …", without changing its status or its run. When the run ends waiting for review, stopped with a recorded session, or as a failed reply, the waiting reply SHALL be sent at once like a reply to a needs-review task. A run that ends any other way SHALL keep the waiting reply for the next run.

#### Scenario: Replying while the task runs
- **GIVEN** a running task
- **WHEN** you send "Also handle the empty state"
- **THEN** the task keeps running and its row shows "Reply queued: Also handle the empty state"
- **AND** when the run finishes, the task is pending with that reply queued and its next run resumes the session with only that reply

#### Scenario: Stopping a task with a waiting reply
- **GIVEN** a running task with a waiting reply
- **WHEN** you stop it after its session started
- **THEN** the reply is sent right away, resuming the stopped session

#### Scenario: Replying to a task that hasn't run yet
- **GIVEN** a pending task that never ran
- **WHEN** you send a reply
- **THEN** the task's first run sends its message as usual, and the reply is sent once that run ends waiting for review

### Requirement: Reply box note while it runs
The reply box of a pending or running task SHALL say "Sent when the current run ends." instead of its usual note.

#### Scenario: Reply box on a running task
- **WHEN** you open a running task
- **THEN** its reply box says "Sent when the current run ends."
