# github-issues Specification

## Purpose

Turn a repo's GitHub issues into queued tasks, automatically by polling or on request, through the user's own `gh` CLI login, and optionally close an issue when its task is marked finished.

## Requirements

### Requirement: GitHub access only through the gh CLI login
The system SHALL reach GitHub for issues only by running the `gh` CLI on this computer with its own login, and SHALL NOT store, read or ask for a GitHub token. The GitHub repository SHALL be the one named by the repo's `origin` remote (ssh, `ssh://` or https GitHub URL), read on the machine the repo lives on; `gh` itself SHALL always run on this computer, also for a repo on an SSH host.

#### Scenario: Issues listed through gh
- **WHEN** the app lists a repo's issues
- **THEN** it runs `gh api` for `repos/<owner>/<name>/issues` with `owner/name` taken from the repo's `origin` URL
- **AND** no token is passed to or saved by the app

#### Scenario: SSH repo
- **WHEN** a repo on SSH host `dev` has issue import on
- **THEN** its `origin` is read on `dev` and `gh` runs on this computer

#### Scenario: Origin is not on GitHub
- **WHEN** a repo with issue import on has no `origin`, or an `origin` that is not a GitHub URL
- **THEN** no task is queued and the repo's issue status shows "Not a GitHub repo"

### Requirement: gh login remembered and gh calls time-limited
The gh login's user name (for Opened by me and Assigned to me) SHALL be asked once and remembered until the app restarts, so switching `gh` accounts takes effect after a restart. A `gh` call SHALL be stopped and reported as an error after 60 seconds (30 seconds for reading the login and the origin).

#### Scenario: Switching gh accounts
- **WHEN** the user runs `gh auth switch` to another account while the app runs
- **THEN** Opened by me and Assigned to me keep using the first account's name until the app restarts

#### Scenario: gh hangs
- **WHEN** listing a repo's issues takes more than 60 seconds
- **THEN** the call is stopped and the repo's issue status shows the error

### Requirement: Polling only while the app is open and allowed in Settings
The system SHALL poll for new issues only while the app is running and the Settings "Allow issue polling" switch is on (off by default), and SHALL NOT poll for hidden repos or repos whose issue mode is Off. Polling pauses while this machine is not the active one (see active-machine).

#### Scenario: Polling switched off
- **WHEN** "Allow issue polling" is off
- **THEN** no repo's issues are requested by polling and no issue task is queued by polling

#### Scenario: Hidden repo skipped
- **WHEN** polling runs and a repo with an issue mode other than Off is hidden (see visibility)
- **THEN** that repo's issues are not requested

#### Scenario: Turning polling on
- **WHEN** the user turns "Allow issue polling" on in Settings
- **THEN** every eligible repo is polled right away

#### Scenario: Saving a repo's issue rule
- **WHEN** polling is allowed and the user saves a repo's issue mode, label or template
- **THEN** every eligible repo is polled right away

### Requirement: Poll interval
The system SHALL poll at most once per the Settings poll interval (1 to 1440 minutes, default 2), checking about twice a minute whether the interval has passed, so a changed interval applies without a restart.

#### Scenario: Interval not yet passed
- **WHEN** the last poll was less than the configured minutes ago
- **THEN** no new poll is made

#### Scenario: Interval passed
- **WHEN** the configured minutes have passed since the last poll
- **THEN** every eligible repo is polled again

### Requirement: Conditional requests with ETags
The system SHALL send the previous list's ETag with each poll of the same repo and query, and SHALL treat a `304 Not Modified` answer as "nothing new". A different query (mode or label changed) or GitHub repository SHALL drop the saved ETag.

#### Scenario: Unchanged issue list
- **WHEN** a poll sends `If-None-Match` with the saved ETag and GitHub answers 304
- **THEN** no task is queued

#### Scenario: Query changed
- **WHEN** the repo's issue mode or label changed since the ETag was saved
- **THEN** the next poll is sent without `If-None-Match`

### Requirement: Per-repo issue mode
Each repo SHALL have an issue mode picked on the Repos page: Off, Opened by me (issues created by the gh login's user), Assigned to me (assigned to that user), With label (issues with the given label), or Any open issue. Only open issues SHALL be listed, and pull requests SHALL never become issue tasks. With label SHALL be refused without a label; the label is at most 50 characters.

#### Scenario: Opened by me
- **WHEN** a repo's mode is Opened by me
- **THEN** only open issues created by the gh login's user are requested

#### Scenario: With label but no label
- **WHEN** the user saves mode With label with a blank label
- **THEN** the change is refused with "Pick a label for issue import"

#### Scenario: Pull requests in the list
- **WHEN** the issue list contains a pull request
- **THEN** no task is queued for it

### Requirement: Issues opened before import was turned on are not polled in
The system SHALL record when a repo's issue mode is turned on (from Off), and polling SHALL queue only issues created at or after that time. Turning the mode Off SHALL clear that time, so turning it on again starts a new baseline.

#### Scenario: Older issue
- **WHEN** polling finds an open matching issue created before the repo's import was turned on
- **THEN** no task is queued for it

#### Scenario: Off then on again
- **WHEN** the user turns a repo's mode Off and later on again
- **THEN** only issues created after the second switch-on are polled in

### Requirement: Each issue is queued once by polling
The system SHALL remember, per repo, which issue numbers were already queued, recording each one as soon as its task is queued (so a poll cut short never queues one twice), and polling SHALL NOT queue the same issue again.

#### Scenario: Already queued issue
- **WHEN** a poll returns an issue that polling queued before
- **THEN** no second task is queued for it, even if the earlier task has finished or been discarded

### Requirement: Issue tasks are queued oldest first
The system SHALL queue one task per new matching issue, however many there are, in the order the issues were created (oldest first), for the repo whose rule matched.

#### Scenario: Several new issues
- **WHEN** a poll finds issues #7 (newer) and #5 (older), both new and matching
- **THEN** the task for #5 is queued before the task for #7

### Requirement: Issue task message from the repo template
The task message SHALL be the repo's template with `{number}`, `{title}`, `{body}` and `{url}` filled in once each (a missing body becomes empty; placeholders inside the filled values stay as they are). The template SHALL be editable on the Repos page, have a Reset to the default, and the resulting message SHALL be the visible, editable task message, not hidden text.

#### Scenario: Template filled
- **WHEN** issue #12 "Crash on save" is queued with the template `#{number} {title}`
- **THEN** the task message is `#12 Crash on save`

#### Scenario: Placeholder in issue text
- **WHEN** an issue body contains the text `{title}`
- **THEN** that text appears literally in the task message

#### Scenario: Old default template
- **WHEN** a repo still has the previous default template (without the "already fixed" line)
- **THEN** it is read as the current default template

### Requirement: Issue tasks run on Opus
Every task queued from a GitHub issue SHALL be stored with model `opus`, whatever the Settings model is, and SHALL record the issue it came from (GitHub repository, number, URL).

#### Scenario: Issue task model
- **WHEN** a task is queued from an issue
- **THEN** its model is `opus` and its source names the issue number and URL

### Requirement: Check for issues
The Repos page's "Check for issues" button SHALL ask GitHub at once, whether polling is allowed or not, and queue one task per open issue matching the repo's mode (Off counts as any open issue), oldest first, ignoring the switch-on time and whether the issue was queued before, however many open issues match. It SHALL skip only an issue whose task is on the queue now, and SHALL NOT use or change the polling ETag. It SHALL report how many it queued.

#### Scenario: Manual check queues older issues
- **WHEN** the user clicks Check for issues on a repo with an issue opened before import was on, and one finished earlier
- **THEN** both are queued and the page says "Queued 2 issues"

#### Scenario: Issue already on the queue
- **WHEN** the user clicks Check for issues twice
- **THEN** the second click queues nothing and the page says "No issues to queue"

#### Scenario: More than one page of issues
- **WHEN** the repo has 80 open matching issues, none on the queue, and the user clicks Check for issues
- **THEN** 80 tasks are queued, oldest first

#### Scenario: Polling off
- **WHEN** "Allow issue polling" is off and the user clicks Check for issues
- **THEN** the check still runs

### Requirement: One issue check at a time per repo
A check asked while a check or poll of the same repo is still running SHALL be refused with 409 "Already checking this repo's issues." and queue nothing.

#### Scenario: Check already running
- **WHEN** a check or poll for the repo is still in progress and another check is asked
- **THEN** the second is refused with 409 "Already checking this repo's issues."

### Requirement: Issue status on the Repos page
The Repos page SHALL show, for a repo with an issue mode on, the GitHub repository and when it was last checked, "Issue polling is off in Settings" while polling is off, or the last error: "GitHub CLI not found. Install it and run gh auth login." when gh is missing and "Log in with gh auth login." when gh is logged out.

#### Scenario: gh not logged in
- **WHEN** gh answers 401 or reports bad credentials
- **THEN** the repo's issue status shows "Log in with gh auth login."

#### Scenario: gh missing
- **WHEN** the gh command can't be found
- **THEN** the status shows "GitHub CLI not found. Install it and run gh auth login."

### Requirement: Close the issue when its task is marked finished
When a repo's "Close the issue when I mark the task finished" switch is on and the user marks an issue task finished (see task-review), the system SHALL comment on and close the issue as completed, only if it is still open. The comment SHALL be "Done in <short commit>." when HEAD moved since the task started, else "Done.". A failure SHALL be logged and SHALL NOT affect the task.

#### Scenario: Close on finish
- **WHEN** an issue task of a repo with close-on-finish is marked finished and HEAD is a new commit
- **THEN** the issue gets the comment "Done in <7-char hash>." and is closed with reason completed

#### Scenario: Switch off or issue already closed
- **WHEN** the repo's close-on-finish is off, or the issue is already closed
- **THEN** no comment is posted and nothing is closed

### Requirement: Issues are never closed except on Mark finished
The system itself SHALL NOT comment on or close an issue when its task finishes running, is discarded, or is edited; only Mark finished does it. The agent can still act on the issue through the task message: the default template tells it that if the issue is already fixed and it is 90–100% confident, it may comment on the issue and close it.

#### Scenario: Run ends
- **WHEN** an issue task's run ends and the task awaits review
- **THEN** the app has not commented on or closed the issue

#### Scenario: Default template
- **WHEN** a repo uses the default issue template
- **THEN** the task message includes the line saying an already-fixed issue may be commented on and closed
