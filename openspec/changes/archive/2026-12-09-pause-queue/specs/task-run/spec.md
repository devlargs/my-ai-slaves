## ADDED Requirements

### Requirement: Pause the queue
The system SHALL let you pause the whole queue. While it is paused no queued task, reply or fallback SHALL start, and every task running on this computer SHALL be stopped (as Cancel a running task stops it) and put back to pending in its place, its live output so far kept and its log saying "Paused with the queue: it runs again when you resume it."

#### Scenario: Pause with two tasks running
- **GIVEN** two tasks are running and three are pending
- **WHEN** the queue is paused
- **THEN** both CLIs are stopped, both tasks are pending again with their output still shown, and nothing starts

#### Scenario: Queueing while paused
- **WHEN** a task is queued while the queue is paused
- **THEN** it is pending with the waiting note "Queue paused. Resume it to start tasks." and does not start

### Requirement: Resume the queue
The system SHALL start the queue again on resume: the tasks the pause stopped run again like tasks restarted for an update (a reply resumes its session with the same reply; a first run starts over in a new session), and pending tasks start in queue order as before.

#### Scenario: Resume after a reply was stopped
- **GIVEN** a paused queue whose first pending task was stopped mid-reply
- **WHEN** the queue is resumed
- **THEN** that task resumes its session with the same reply and the scheduler starts tasks again in queue order

### Requirement: The pause is saved
The system SHALL save the pause in the queue file, so it holds after a restart and on every computer sharing the data folder, each stopping its own runs once it sees it.

#### Scenario: Restart while paused
- **WHEN** the app restarts while the queue is paused
- **THEN** the queue is still paused and nothing starts

## MODIFIED Requirements

### Requirement: Waiting tasks say why
The system SHALL show a waiting note on each pending task that cannot start, naming the reason: a paused queue, no free slot, busy repo, repo no longer registered, repo unreachable, repo path missing on this machine, a git action in progress, a task that could not be set up to run, no account available (with when the next frees up), an account's CLI that failed to start, an account being deleted, a hidden repo or another active machine. This is the one home of the waiting notes.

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
