# task-review Specification

## Purpose

Reviewing what a task did while it is still on the queue: its task view, the diff of the checkout since the task started, replying to it, retrying it, and ending it with Mark finished or Discard.

## Requirements

### Requirement: Tasks wait for review
A task whose run finished SHALL stay on the queue as needs-review (and a stopped one as interrupted, as defined in `task-run`; a failed reply also returns to needs-review, `task-run` › Run outcomes) and SHALL NOT run again until you reply to it or retry it. It SHALL leave the queue only when you mark it finished, discard it or edit it as a draft.

#### Scenario: A run finishes
- **WHEN** a task's run ends successfully
- **THEN** the task stays on the queue as needs-review with the run's session recorded
- **AND** no other run of it starts on its own

### Requirement: Diff size limits
A diff without recorded runs SHALL include at most 200 untracked files. Every diff SHALL list an untracked file over 2 MB as "Too large to show" instead of its contents, and SHALL stop the patch at about 8 MB at a whole file, saying the diff was cut short. The diff view SHALL then say "Some files aren't listed: the diff is over the size limit."

#### Scenario: A large log file was created
- **WHEN** the agent left an untracked 5 MB log file
- **THEN** the diff lists that file as "Too large to show" and still shows the other files

### Requirement: Diff errors
The diff SHALL answer 409 "This task hasn't run yet." for a queued task with no recorded checkout or run, 404 for a run it doesn't have, 409 for a task with no repository, and 404 for a task that is neither in the queue nor in History.

#### Scenario: Diff of a task that never ran
- **WHEN** `GET /api/tasks/:id/diff` is called for a pending task that never started
- **THEN** it answers 409 "This task hasn't run yet."

### Requirement: Old ai/ branch diffs are read-only
For a task from an older version that recorded an `ai/<task-id>` branch and no checkout, the diff SHALL show that branch against its recorded base commit, labelled as a branch from an older version, and SHALL NOT change the branch.

#### Scenario: A legacy task
- **WHEN** a task with only an old `ai/` branch record is opened on its Diff tab
- **THEN** the diff shows "ai/<task-id> ← <base commit>" and the branch is untouched

### Requirement: Diff view
The Diff tab SHALL show a header "<ref> · changes from this prompt", a picker of the task's prompts when it has more than one recorded run, a Refresh button, a file list with "All files (N)" and each file's added/removed line counts, and the files' unified diffs drawn lazily. A file with more than 1500 changed lines SHALL be shown only after "Show it"; binary files SHALL say "Binary file". With no changes it SHALL say "This prompt changed no files."

#### Scenario: Picking a file
- **WHEN** you click a file in the list
- **THEN** only that file's diff is shown until "All files" is clicked

#### Scenario: A huge lockfile
- **WHEN** a changed file has 4000 changed lines
- **THEN** it shows "Large diff, not shown by default: 4,000 lines." with a "Show it" button

#### Scenario: Picking a prompt
- **GIVEN** a task with a message and one reply, both of which changed files
- **WHEN** you pick the first prompt in the header's picker
- **THEN** the file list and the diffs show only what that prompt changed

### Requirement: When the Diff tab is offered
In the queue's task view the Diff tab SHALL be enabled only for a needs-review or interrupted task with a recorded checkout (or old branch). Ask and Plan tasks (`task-modes`) SHALL have no Diff tab in the queue, since what changed in the checkout meanwhile is not their work; their Mark as finished and Discard buttons SHALL show above the Live output instead. This is the one home of the Diff tab rule; History's is in `task-history`.

#### Scenario: A Plan task waiting for review
- **WHEN** a Plan-mode task is needs-review
- **THEN** its view has Live and History tabs only, with Mark as finished and Discard above the live output

#### Scenario: A running task
- **WHEN** a task is running
- **THEN** its Diff tab is disabled and the Live tab is shown

### Requirement: Mark finished
Mark as finished (`POST /api/tasks/:id/finish`, from the queue row or the Diff tab) SHALL be allowed only for a needs-review or interrupted task, else 409. It SHALL remove the task from the queue, record it in its activity as marked finished ("Marked finished.") with the task's session, list it in History as done, and SHALL NOT touch the repo (no commit, branch, stash or reset).

#### Scenario: Finishing a reviewed task
- **GIVEN** a needs-review task whose agent left uncommitted changes
- **WHEN** you click Mark as finished
- **THEN** the task leaves the queue and History lists it as done
- **AND** the repo's commits, branches and uncommitted changes are exactly as before

#### Scenario: Finishing a pending task
- **WHEN** finish is called for a pending task
- **THEN** it answers 409 "This task is pending; only a task waiting for review or interrupted can be marked finished."

### Requirement: Discard
Discard (`POST /api/tasks/:id/discard`, after a confirmation dialog, the request itself carrying an explicit confirmation) SHALL remove a task in any state from the queue; a running task SHALL be stopped first ("Stop and discard"). It SHALL record the task as discarded with its session, list it in History as discarded, and leave the repo as it is. A request without the confirmation SHALL answer 400.

#### Scenario: Discarding a running task
- **WHEN** you confirm "Stop and discard" on a running task
- **THEN** its run is stopped, it leaves the queue, and History lists it as discarded with "Stopped and discarded. The repo was left as it is."

#### Scenario: Discard without confirmation
- **WHEN** discard is posted with an empty body
- **THEN** it answers 400 and the task stays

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

### Requirement: Reply box
The reply box SHALL take text, attached files, bound saved prompts and `/` skills like the composer, keep its unsent text and files per task, say "Continues the same session. Base and repo prompts aren't re-sent.", and have the Mode picker defined in `task-modes` › Reply box mode picker. Its Send button SHALL stay disabled until it has text or a file.

#### Scenario: Reply box on a reviewed task
- **WHEN** you open a needs-review task
- **THEN** its reply box says "Continues the same session. Base and repo prompts aren't re-sent." and Send is disabled until you type or attach something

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

### Requirement: Retry
Retry (`POST /api/tasks/:id/retry`, offered on interrupted rows) SHALL run the task's original message again in a new session: status pending, session, replies and queued reply cleared, recorded as queued again ("Retry: running the task again in a new session."). It SHALL be allowed only for interrupted or needs-review tasks, else 409, and SHALL leave the repo as it is.

#### Scenario: Retrying a stopped task
- **WHEN** you click Retry on an interrupted task
- **THEN** it is pending with no session and its next run sends its original message as a first run

### Requirement: Task view
The queue's task view SHALL show the task's title, status, a Discard button while pending or running, a "Git graph" button (a menu of its repos for a cross-repo task) that opens the repo's commit graph, its repo, other repos, current account, override, model, effort, non-Auto mode, start checkout, GitHub issue link and id, a waiting note when it has one, what the CLI received (`prompt-assembly`), the Live, Diff and History tabs and its message (Task message in the task view).

#### Scenario: Opening a task from an issue
- **WHEN** a task queued from GitHub issue #12 is opened
- **THEN** its header shows "from Issue #12" linking to the issue

### Requirement: Task History tab
The task view's History tab SHALL show the task's activity log entries as a timeline (`GET /api/tasks/:id/history`), refreshed when the task changes.

#### Scenario: Reading what happened
- **WHEN** you open the History tab of a task that fell back to another account
- **THEN** the timeline shows it being queued, started, hitting the limit, falling back and finishing, in order

### Requirement: Diff file list shows folders
The Diff view's file list SHALL show where each file lives: as a folder tree by default, where clicking a folder collapses or opens it and a folder holding only one folder is shown together with it as one row, or as full paths, switched with a Path / Tree toggle. Either way each file keeps its added/removed line counts.

#### Scenario: Files in folders
- **WHEN** a task changed `openspec/changes/x/specs/a/spec.md`, `openspec/changes/x/specs/b/spec.md` and `package.json`
- **THEN** the list shows a folder row `openspec/changes/x/specs` with folders `a` and `b` under it, each holding its `spec.md`, and `package.json` at the top level

#### Scenario: Full paths
- **WHEN** the user picks Path on the toggle
- **THEN** each file is listed with its full path, still with its added/removed counts

### Requirement: Task message in the task view
Until a task has a logged first run, its queue task view SHALL show the collapsible task message with its files. Once it has one, the view SHALL show the message only through what the CLI received ("View exact text") and SHALL list the task's files with what the CLI received.

#### Scenario: A task that hasn't run yet
- **WHEN** a pending task that never ran is opened
- **THEN** its view shows the collapsible task message with its files

#### Scenario: A task that has run
- **WHEN** a task whose first run was logged is opened
- **THEN** its view shows no separate task message panel, its "View exact text" shows the message as sent, and its files are listed with what the CLI received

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

### Requirement: The diff of a task's prompts
`GET /api/tasks/:id/diff` SHALL return only what one of the task's own runs changed, as recorded when it ran (`task-run` › Each run's changes recorded): never edits from before it, from other tasks or made after it. It SHALL list the task's recorded runs, and `?run=<n>` picks one; without it, the latest run that changed something SHALL be returned (the latest run when none did).

#### Scenario: Another task ran later
- **GIVEN** a needs-review task that changed `a.ts`
- **WHEN** another task in the same repo changes `b.ts` and the first one's diff is read
- **THEN** it shows `a.ts` only

#### Scenario: The agent committed and left a new file
- **GIVEN** a task whose agent committed a change and left an untracked file
- **WHEN** its diff is read
- **THEN** the patch holds the committed change and the new file

#### Scenario: A reply
- **GIVEN** a task that changed `a.ts` and then `b.ts` in a reply
- **WHEN** its diff is read
- **THEN** it shows `b.ts` only, and picking the first prompt's run shows `a.ts` only

### Requirement: The diff of a task without recorded runs
For a task with no recorded runs, `GET /api/tasks/:id/diff` SHALL return everything that changed in the main repo's checkout since the start commit recorded on its first run (`task-run`), committed or not, with the branch now checked out (or since HEAD forked from the default branch, when it no longer contains that commit). Reading it SHALL use read-only git only (`repo-safety`).

#### Scenario: The agent committed and left a new file
- **GIVEN** a task that started on `main` and whose agent committed a change and left an untracked file
- **WHEN** its diff is read
- **THEN** the patch holds the committed change and the new file, and its ref is `main`

#### Scenario: You switched branches since
- **GIVEN** the checkout is now on a branch that doesn't contain the start commit
- **WHEN** the diff is read
- **THEN** it shows the changes since the current branch forked from the default branch

### Requirement: Diff view without recorded runs
For a task without recorded runs the Diff tab's header SHALL be "<ref> · changes since <short commit>" (plus "(started on <ref>)" when the branch changed), and with no changes it SHALL say "No changes in the checkout since the task started."

#### Scenario: A task from before runs were recorded
- **WHEN** a task that ran in an older version is opened on its Diff tab
- **THEN** its header names the commit the changes are compared to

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
