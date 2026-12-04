# Spec Delta

## Purpose

Reviewing what a task did while it is still on the queue: its task view, the diff of the checkout since the task started, replying to it, retrying it, and ending it with Mark finished or Discard.

## ADDED Requirements

### Requirement: Tasks wait for review
A task whose run finished SHALL stay on the queue as `needs-review` (and a stopped one as `interrupted`, as defined in `task-run`) and SHALL NOT run again until you reply to it or retry it. It SHALL leave the queue only when you mark it finished, discard it or edit it as a draft.

#### Scenario: A run finishes
- **WHEN** a task's run ends successfully
- **THEN** the task stays on the queue as needs-review with the run's session recorded
- **AND** no other run of it starts on its own

### Requirement: Where the checkout was when the task started
The system SHALL record, read-only, the branch (or the commit when HEAD is detached) and commit the task's main repo was on when its first run started, show it in the task view as "started on <ref>@<short commit>", and SHALL NOT change it on later runs or replies. A task with no repository SHALL record none.

#### Scenario: A reply after the agent committed
- **GIVEN** a task first ran on `main` at commit `abc1234`
- **WHEN** a reply runs after the agent made commits
- **THEN** the task still shows "started on main@abc1234"

### Requirement: The diff since the task started
`GET /api/tasks/:id/diff` SHALL return everything that changed in the main repo's checkout since the recorded start commit (committed, uncommitted and new untracked files), with the branch now checked out. When the start commit is no longer an ancestor of HEAD, the diff SHALL start from where HEAD forks from the repo's default branch. Reading it SHALL use read-only git only (`repo-safety`).

#### Scenario: The agent committed and left a new file
- **GIVEN** a task that started on `main` and whose agent committed a change and left an untracked file
- **WHEN** its diff is read
- **THEN** the patch holds the committed change and the new file, and its ref is `main`

#### Scenario: You switched branches since
- **GIVEN** the checkout is now on a branch that doesn't contain the start commit
- **WHEN** the diff is read
- **THEN** it shows the changes since the current branch forked from the default branch

### Requirement: Diff size limits
The diff SHALL include at most 200 untracked files, SHALL list an untracked file over 2 MB as "Too large to show" instead of its contents, and SHALL stop the patch at about 8 MB at a whole file, marking the response `truncated`. The diff view SHALL then say "Some files aren't listed: the diff is over the size limit."

#### Scenario: A large log file was created
- **WHEN** the agent left an untracked 5 MB log file
- **THEN** the diff lists that file as "Too large to show" and still shows the other files

### Requirement: Diff errors
The diff SHALL answer 409 "This task hasn't run yet." for a queued task with no recorded checkout, 409 for a task with no repository, and 404 for a task that is neither in the queue nor in History.

#### Scenario: Diff of a task that never ran
- **WHEN** `GET /api/tasks/:id/diff` is called for a pending task that never started
- **THEN** it answers 409 "This task hasn't run yet."

### Requirement: Old ai/ branch diffs are read-only
For a task from an older version that recorded an `ai/<task-id>` branch and no checkout, the diff SHALL show that branch against its recorded base commit, labelled as a branch from an older version, and SHALL NOT change the branch.

#### Scenario: A legacy task
- **WHEN** a task with only an old `ai/` branch record is opened on its Diff tab
- **THEN** the diff shows "ai/<task-id> ← <base commit>" and the branch is untouched

### Requirement: Diff view
The Diff tab SHALL show a header "<ref> · changes since <short commit>" (plus "(started on <ref>)" when the branch changed), a Refresh button, a file list with "All files (N)" and each file's added/removed line counts, and the files' unified diffs drawn lazily. A file with more than 1500 changed lines SHALL be shown only after "Show it"; binary files SHALL say "Binary file". With no changes it SHALL say "No changes in the checkout since the task started."

#### Scenario: Picking a file
- **WHEN** you click a file in the list
- **THEN** only that file's diff is shown until "All files" is clicked

#### Scenario: A huge lockfile
- **WHEN** a changed file has 4000 changed lines
- **THEN** it shows "Large diff, not shown by default: 4,000 lines." with a "Show it" button

### Requirement: When the Diff tab is offered
In the queue's task view the Diff tab SHALL be enabled only for a needs-review or interrupted task with a recorded checkout (or old branch). Ask and Plan tasks SHALL have no Diff tab; their Mark as finished and Discard buttons SHALL show above the Live output instead.

#### Scenario: A Plan task waiting for review
- **WHEN** a Plan-mode task is needs-review
- **THEN** its view has Live and History tabs only, with Mark as finished and Discard above the live output

#### Scenario: A running task
- **WHEN** a task is running
- **THEN** its Diff tab is disabled and the Live tab is shown

### Requirement: Mark finished
Mark as finished (`POST /api/tasks/:id/finish`, from the queue row or the Diff tab) SHALL be allowed only for a needs-review or interrupted task, else 409. It SHALL remove the task from the queue, log `marked-finished` ("Marked finished.") with the task's session, list it in History as done, and SHALL NOT touch the repo (no commit, branch, stash or reset).

#### Scenario: Finishing a reviewed task
- **GIVEN** a needs-review task whose agent left uncommitted changes
- **WHEN** you click Mark as finished
- **THEN** the task leaves the queue and History lists it as done
- **AND** the repo's commits, branches and uncommitted changes are exactly as before

#### Scenario: Finishing a pending task
- **WHEN** finish is called for a pending task
- **THEN** it answers 409 "This task is pending; only a task waiting for review or interrupted can be marked finished."

### Requirement: Discard
Discard (`POST /api/tasks/:id/discard` with body `{"confirm": true}`, after a confirmation dialog) SHALL remove a task in any state from the queue; a running task SHALL be stopped first ("Stop and discard"). It SHALL log `discarded` with the task's session, list it in History as discarded, and leave the repo as it is. A request without the confirmation SHALL answer 400.

#### Scenario: Discarding a running task
- **WHEN** you confirm "Stop and discard" on a running task
- **THEN** its run is stopped, it leaves the queue, and History lists it as discarded with "Stopped and discarded. The repo was left as it is."

#### Scenario: Discard without confirmation
- **WHEN** discard is posted with an empty body
- **THEN** it answers 400 and the task stays

### Requirement: Reply to a task on the queue
The task view SHALL show a reply box for a needs-review task and for an interrupted task with a recorded session. A reply (`POST /api/tasks/:id/reply`) SHALL put the task back to `pending` with the reply queued, log a `reply` entry, and run as a resumed session that sends only the reply, as defined in `prompt-assembly`. An empty reply (no text, no file) SHALL answer 400; a task in any other state SHALL answer 409.

#### Scenario: Replying to a reviewed task
- **WHEN** you send "Also update the tests" to a needs-review task
- **THEN** the task is pending with "Reply queued: Also update the tests" on its row
- **AND** its next run resumes the recorded session with only that reply

#### Scenario: Replying to a pending task
- **WHEN** a reply is posted for a pending task
- **THEN** it answers 409 "You can reply to a task once it's waiting for review or was stopped after its session started."

### Requirement: Only one reply at a time
The system SHALL refuse with 409 a second reply sent while the first one is still queued, so a queued reply is never overwritten.

#### Scenario: Two quick replies
- **WHEN** two replies are posted for the same needs-review task one right after the other
- **THEN** the first is queued and the second answers 409

### Requirement: Reply box
The reply box SHALL take text, attached files, bound saved prompts and `/` skills like the composer, keep its unsent text and files per task, and say "Continues the same session. Base and repo prompts aren't re-sent." Its Mode picker SHALL start on Auto for a Plan task and on the task's mode otherwise; the mode picked SHALL become the task's mode from that reply on (`task-modes`).

#### Scenario: Approving a plan
- **GIVEN** a Plan task waiting for review
- **WHEN** you open its reply box
- **THEN** the Mode picker shows Auto, and sending the reply makes the task's mode Auto

### Requirement: Cancel a queued reply
Cancelling a pending task whose reply is queued and whose session is recorded SHALL drop that reply, put the task back to needs-review with its earlier work, and log `cancelled` ("Queued reply cancelled."). It SHALL NOT remove the task from the queue.

#### Scenario: Taking back a reply
- **WHEN** you click "Cancel the queued reply" on a task's row
- **THEN** the task is needs-review again and the reply is not sent

### Requirement: A failed reply returns to review
A reply run that fails SHALL put the task back to needs-review with its earlier work and log a warning "Reply run failed: …", instead of removing the task from the queue.

#### Scenario: The reply's CLI exits with an error
- **WHEN** a reply run fails
- **THEN** the task is needs-review again and its activity has "Reply run failed: <reason>"

### Requirement: Retry
Retry (`POST /api/tasks/:id/retry`, offered on interrupted rows) SHALL run the task's original message again in a new session: status pending, session, replies and queued reply cleared, logged `queued` ("Retry: running the task again in a new session."). It SHALL be allowed only for interrupted or needs-review tasks, else 409, and SHALL leave the repo as it is.

#### Scenario: Retrying a stopped task
- **WHEN** you click Retry on an interrupted task
- **THEN** it is pending with no session and its next run sends its original message as a first run

### Requirement: Task view
The queue's task view SHALL show the task's title, status, a Discard button while pending or running, a "Git graph" button that opens the commit graph of the task's repo (a menu of its repos for a cross-repo task), its repo, other repos, current account, override, model, effort, non-Auto mode, start checkout, GitHub issue link and id, a waiting note when it has one, what the CLI received (`prompt-assembly`), the Live, Diff and History tabs, and the collapsible task message with its files.

#### Scenario: Opening a task from an issue
- **WHEN** a task queued from GitHub issue #12 is opened
- **THEN** its header shows "from Issue #12" linking to the issue

### Requirement: Task History tab
The task view's History tab SHALL show the task's activity log entries as a timeline (`GET /api/tasks/:id/history`), refreshed when the task changes.

#### Scenario: Reading what happened
- **WHEN** you open the History tab of a task that fell back to another account
- **THEN** the timeline shows its queued, started, limit-hit, fallback and finished entries in order
