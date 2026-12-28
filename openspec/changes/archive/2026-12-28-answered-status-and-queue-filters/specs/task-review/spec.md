## ADDED Requirements

### Requirement: Answered tasks
A needs-review task whose mode is Ask or Plan SHALL be shown as "answered" wherever its status is shown, and one whose mode is Auto as "review". Answered SHALL only be a way of showing it: the stored status stays needs-review, and everything a needs-review task allows (reply, retry, pin, Mark finished, Discard) applies to it. A reply that runs in another mode SHALL change how the task is shown once that run ends. This is the one home of this rule.

#### Scenario: A question is answered
- **WHEN** an Ask or Plan task's run ends successfully
- **THEN** its badge reads "answered"

#### Scenario: An Auto task finishes
- **WHEN** an Auto task's run ends successfully
- **THEN** its badge reads "review"

#### Scenario: A plan is approved
- **GIVEN** an answered Plan task
- **WHEN** you reply "go ahead" in Auto and that run finishes
- **THEN** its badge reads "review"

## MODIFIED Requirements

### Requirement: Cancel a queued reply
Cancelling a pending task whose reply is queued and whose session is recorded SHALL drop that reply, put the task back to needs-review with its earlier work and the mode of its last run, and record it as cancelled ("Queued reply cancelled."). It SHALL NOT remove the task from the queue. Cancelling a waiting reply SHALL drop only that reply and leave the task's status and run as they are. This is the one home of this rule.

#### Scenario: Taking back a reply
- **WHEN** you click "Cancel the queued reply" on a task's row
- **THEN** the task is needs-review again and the reply is not sent

#### Scenario: Taking back a question about finished work
- **GIVEN** a finished Auto task with a queued reply in Ask
- **WHEN** you cancel that reply
- **THEN** the task's mode is Auto again and its badge reads "review"

#### Scenario: Taking back a reply to a running task
- **GIVEN** a running task with a waiting reply
- **WHEN** you click "Cancel the queued reply" on its row (`POST /api/tasks/:id/cancel-reply`)
- **THEN** the reply is dropped and the task keeps running
