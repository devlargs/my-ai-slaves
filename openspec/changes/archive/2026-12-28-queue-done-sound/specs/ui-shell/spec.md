# Spec Delta

## ADDED Requirements

### Requirement: Sound when the queue is done
When a task finishes or fails and the queue then has no pending or running task, the page SHALL play one short chime, whether or not its window is the active one and whether or not system notifications are allowed. Drafts, interrupted tasks and tasks waiting for review SHALL NOT count as left to do.

#### Scenario: Last task finishes
- **GIVEN** one task is running and none is pending
- **WHEN** it finishes and is ready for review
- **THEN** the chime plays once

#### Scenario: Last task fails
- **GIVEN** one task is running and none is pending
- **WHEN** it fails
- **THEN** the chime plays once

#### Scenario: More tasks to do
- **WHEN** a task finishes while another is pending or running
- **THEN** no sound plays

#### Scenario: Queue emptied by hand
- **WHEN** the user discards the last pending task or pauses the queue
- **THEN** no sound plays

### Requirement: The queue sound plays once and only when allowed
Tasks finishing together, and several tabs of one browser, SHALL give one chime. The page SHALL stay silent, with no error, while the browser does not let it play sound (it has not been clicked or typed in since it loaded).

#### Scenario: Two tabs open
- **WHEN** the last task finishes while the app is open in two tabs of the same browser
- **THEN** the chime is heard once

#### Scenario: Browser tab not used yet
- **WHEN** the last task finishes in a browser tab nobody has clicked or typed in since it loaded
- **THEN** no sound plays and no error is shown
