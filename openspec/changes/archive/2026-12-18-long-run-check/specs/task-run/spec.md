## ADDED Requirements

### Requirement: Long-run check
The system SHALL ask, once a run has gone 20 minutes, whether to keep it running or pause it so the next task can start: the task is marked as asking (on every page and machine sharing the data folder) and a "Task still running" notification is sent. With no answer the run goes on. Keeping it running SHALL clear the question until another 20 minutes of the same run have passed; pausing it pauses the task (see Pause one task). The question SHALL go when the run ends or the app restarts.

#### Scenario: A run passes 20 minutes
- **WHEN** a task's run has gone 20 minutes
- **THEN** the task asks to keep running or pause, and a "Task still running" notification is sent

#### Scenario: Keep running
- **GIVEN** a task asking after 20 minutes
- **WHEN** you choose to keep it running
- **THEN** the question goes away, the run goes on, and it asks again 20 minutes later

#### Scenario: The run ends before you answer
- **WHEN** a task asking after 20 minutes finishes its run
- **THEN** the question goes away and the run ends as usual

### Requirement: Pause one task
The system SHALL let you pause a single running or pending task. A running task SHALL be stopped and put back to pending in its place as Pause the queue does (its live output so far kept), its log saying "Paused by you: it runs again when you resume it." A paused task SHALL not start until resumed, and the rest of the queue SHALL go on.

#### Scenario: Pause after 20 minutes
- **GIVEN** a task asking after 20 minutes and another task waiting for a free slot
- **WHEN** you choose to pause it
- **THEN** its run stops, it is pending with "Paused by you. Resume it to run it again.", and the other task starts

### Requirement: Resume a paused task
The system SHALL start a paused task again when you resume it, in its place in the queue, as a task the queue pause stopped runs again (a reply resumes its session with the same reply; a first run starts over in a new session).

#### Scenario: Resume
- **GIVEN** a task you paused mid-run
- **WHEN** you resume it and a slot is free
- **THEN** it runs again and its output adds to what was shown before

## MODIFIED Requirements

### Requirement: Waiting tasks say why
The system SHALL show a waiting note on each pending task that cannot start, naming why: a paused queue or task, no free slot, busy repo, repo unregistered, unreachable or without a path on this machine, a git action in progress, a task that could not be set up, no account available (with when the next frees up), an account's CLI that failed to start, an account being deleted, a hidden repo or another active machine. This is the one home of the waiting notes.

#### Scenario: Unreachable repo
- **WHEN** a pending task's repo cannot be reached (as defined in `repo-management`)
- **THEN** it waits with "Unable to load <repo> at this time (<reason>). Retrying automatically." and starts once the repo is reachable again

#### Scenario: Path missing
- **WHEN** a pending task's repo has no path on this machine (as defined in `cloud-sync`)
- **THEN** it waits with "Waiting for <repo>'s path on <this machine>: set it on the Repos page."

#### Scenario: Git action in the repo
- **WHEN** a commit-graph action is running in the task's repo (as defined in `commit-graph-actions`)
- **THEN** the task waits with "Waiting for a git action on this repo to finish." and starts once it is done

#### Scenario: Paused queue
- **WHEN** the queue is paused (see Pause the queue)
- **THEN** every pending task waits with "Queue paused. Resume it to start tasks."

#### Scenario: Other conditions
- **WHEN** the repo is hidden, or another machine is active
- **THEN** the task waits as defined in `visibility` and `active-machine`

#### Scenario: A task you paused
- **WHEN** you paused a task
- **THEN** it waits with "Paused by you. Resume it to run it again."
