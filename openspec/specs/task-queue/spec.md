# task-queue Specification

## Purpose

Composing tasks in the Queue page's composer, keeping them on the queue (drafts included), and showing, ordering, searching, filtering, editing and cancelling them there.

## Requirements

### Requirement: Queue a task from the composer
The system SHALL queue a task from the composer's Queue button (or Enter) with the picked repo, account, model, effort, mode, ticked repo prompts, bound saved prompts, attached files and message. The new task SHALL be pending, go to the back of the queue, get an id `task_<4+ digit number>_<slug of its first words>`, be recorded in its activity as queued, and wake the scheduler (`task-run`).

#### Scenario: A message is queued
- **WHEN** you type "Fix the login bug" in the composer and press Queue
- **THEN** `POST /api/tasks` creates a pending task titled "Fix the login bug" at the end of the queue
- **AND** its activity starts with it being queued, with the message, picks, files and prompts

#### Scenario: A long first line is shortened for the title
- **WHEN** the message's first line is longer than 80 characters
- **THEN** the title is its first 79 characters followed by "…"

#### Scenario: A task with no message is titled after its files or prompts
- **WHEN** a task is queued with only attached files (or only bound saved prompts)
- **THEN** its title is the files' names (or the prompts' names) joined by ", "

### Requirement: Queue buttons wait for content
The composer SHALL keep its Queue and Mark as draft buttons disabled until the task has content, as `prompt-assembly` › Empty message refused defines it.

#### Scenario: Only a blank saved prompt is bound
- **WHEN** the composer has no text, no file and only a bound saved prompt whose body and files are empty
- **THEN** Queue and Mark as draft are disabled

### Requirement: Single-select repo picker
The composer's repo picker SHALL pick exactly one repo: picking a repo makes it the task's repo, drops any other repos a loaded draft carried, and closes the list. This is the one home of the picker rule; `cross-repo-tasks` refers to it.

#### Scenario: Picking a repo drops a draft's other repos
- **GIVEN** a loaded draft with a main repo and two other repos
- **WHEN** you pick another repo in the picker
- **THEN** the task has only that repo and the list closes

### Requirement: Repos the picker offers
The repo list SHALL be sorted by name (then machine), filterable by label (the filter is remembered; changing it clears the pick, except that a filter leaving exactly one repo picks that repo), offer "No repository" (`no-repo-tasks`), and leave out repos that have no path on this computer yet (`cloud-sync`) and local repos whose path cannot be one on this computer. A repo whose folder cannot be reached right now SHALL still be offered (see Composer warning for an unreachable repo).

#### Scenario: The last picked repo is remembered
- **WHEN** the Queue page opens again
- **THEN** the repo picked last is selected, or the first listed repo when that one is gone

#### Scenario: A label with one repo picks it
- **GIVEN** the label "next-rivalry" is on exactly one repo
- **WHEN** you choose the "next-rivalry" filter in the picker
- **THEN** that repo is picked and the list stays open

#### Scenario: A label with several repos clears the pick
- **GIVEN** the label "personal" is on three repos
- **WHEN** you choose the "personal" filter in the picker
- **THEN** no repo is picked and only those three repos are listed

#### Scenario: An unreachable repo
- **WHEN** a repo's folder is gone or its SSH host is down
- **THEN** it is still offered in the picker

#### Scenario: A repo without its path on this computer
- **WHEN** a repo's path is missing on this computer
- **THEN** it is not offered in the picker until its path is set

### Requirement: Composer with no pickable repo
The system SHALL replace the composer, when no repo can be picked and "No repository" isn't picked, with a note pointing to the Repos page (to register a repo, or to set the repos' paths on this computer when repos exist) and a link to ask without a repository.

#### Scenario: No repos registered
- **WHEN** no repo is registered
- **THEN** the composer area says "Register a repository first on the Repos page, or ask without a repository."

### Requirement: Composer warning for an unreachable repo
When the picked repo or one of a loaded draft's other repos cannot be reached, the composer SHALL show "Unable to load <repo> at this time (<reason>). You can still queue: the task waits and starts once the repo is reachable." and SHALL still let the task be queued.

#### Scenario: Queueing on an unreachable repo
- **GIVEN** the picked repo's folder cannot be found
- **WHEN** you queue a task
- **THEN** the warning was shown, the task is queued and it waits until the repo is reachable (`task-run` › Waiting tasks say why)

### Requirement: Account picker
The composer's account picker SHALL offer "Repo's account chain" (the default, not stored) and each subscription with its status; a picked subscription SHALL be stored on the task as its override. Queuing on the chain when the repo's chain is empty SHALL be refused with 400, and the composer SHALL warn about it with a link to the Repos page.

#### Scenario: The repo has no account chain
- **GIVEN** the picked repo has an empty account chain and "Repo's account chain" is picked
- **WHEN** the composer shows
- **THEN** it warns "This repo has no account chain. Set one on Repos or pick an account."
- **AND** `POST /api/tasks` for it answers 400

#### Scenario: A subscription is picked
- **WHEN** you pick subscription "work" and queue the task
- **THEN** the task's account override is "work" and the queue row and task view show it

### Requirement: Attaching files to a message
The composer SHALL accept files by paste, drop or the attach button, uploading each one as soon as it is attached (`POST /api/attachments`), at most 10 files and 20 MB per file. A file over 20 MB SHALL be marked "Larger than 20 MB" and not uploaded. Queueing SHALL wait until every upload ends and SHALL be disabled while one has failed. The server SHALL refuse a task, reply or prompt preview naming more than 10 files with 400 "Attach at most 10 files.".

#### Scenario: A screenshot is pasted
- **WHEN** you paste an image into the message box
- **THEN** it appears in the file tray, uploads at once, and is sent with the task as an attached file

#### Scenario: Too many files through the API
- **WHEN** `POST /api/tasks` names 11 attached files
- **THEN** it answers 400 "Attach at most 10 files." and nothing is queued

#### Scenario: A file is too big
- **WHEN** you drop a 25 MB file
- **THEN** the tray shows it as failed with "Larger than 20 MB" and the Queue button stays disabled until it is removed

### Requirement: Unsent message boxes survive page changes and restarts
The system SHALL keep each message box's unsent text, collapsed pastes and uploaded files (the composer's, and each task's reply box separately) in the browser until it is sent, so switching pages or restarting the app brings them back. Sending SHALL forget them.

#### Scenario: Switching pages keeps the composer's text
- **WHEN** you type a message and a screenshot in the composer, go to Settings and come back
- **THEN** the message and the screenshot are still in the composer

### Requirement: Long pastes are collapsed and expanded on send
The system SHALL show a paste of at least 12 lines or 1500 characters as a marker `[Pasted text #N +L lines]` in the message box and SHALL send the full pasted text in its place. A message whose marker's text is no longer kept SHALL NOT be sent; the box SHALL say which marker's text is gone.

#### Scenario: A long log is pasted
- **WHEN** you paste 200 lines into the composer and queue the task
- **THEN** the box showed `[Pasted text #1 +200 lines]`
- **AND** the task's message holds the 200 pasted lines, not the marker

#### Scenario: The text behind a marker is gone
- **WHEN** the box holds a marker whose pasted text is not kept any more and you press Queue
- **THEN** nothing is queued and the box says "The text behind [Pasted text #1 …] is gone. Paste it again or remove the marker."

### Requirement: Keyboard sending
The composer and reply boxes SHALL send on Enter and add a new line on Shift+Enter, and SHALL NOT send while an input method is composing or while the skills menu has a highlighted choice (Enter then completes it).

#### Scenario: Shift+Enter
- **WHEN** you press Shift+Enter in the composer
- **THEN** a new line is added and nothing is queued

### Requirement: Composer picks after queueing
After a task is queued or saved as a draft, the composer SHALL clear the message, files and bound saved prompts, re-tick each repo's default prompts, reset the mode to Auto and reset the model and effort to their defaults ("Default model", "Default effort"), while keeping the picked repo and account for the next task. This is the one home of the composer's state after queueing; `task-modes` and `repo-prompts` refer to it.

#### Scenario: Next task after queueing
- **GIVEN** you queued a Plan task with model Opus and effort High
- **WHEN** the composer resets
- **THEN** its mode is Auto, its model is "Default model", its effort is "Default effort" and its message box is empty

#### Scenario: Restart after queueing
- **GIVEN** you queued a task with model Opus
- **WHEN** you restart the app
- **THEN** the Model picker shows "Default model"

#### Scenario: Queueing fails
- **WHEN** you queue a task with model Opus and the request is refused
- **THEN** the message and the Opus pick stay in the composer

#### Scenario: Repo prompts reset
- **WHEN** you untick default "Repo rules", tick "Frontend" and queue the task
- **THEN** the composer goes back to "Repo rules" ticked and "Frontend" unticked

### Requirement: Prompt preview in the composer
The composer SHALL have a "Preview prompt" switch that, while on, shows the preview defined in `prompt-assembly` › Prompt preview and which layers are included, updated a moment after typing stops.

#### Scenario: Preview is turned on
- **WHEN** you turn on "Preview prompt" and type a message
- **THEN** an "Exactly what will be sent" panel shows the assembled text for the current picks

### Requirement: Drafts
The system SHALL save the composer's task as a draft with "Mark as draft": a draft sits in the queue, SHALL NOT run, is not logged in activity, and needs no account chain. Clicking a draft in the queue SHALL load its message, repos, account, model, effort, mode, prompts and files back into the composer ("Editing draft …", with a button to close the draft).

#### Scenario: A draft never runs
- **WHEN** you mark a task as draft
- **THEN** it shows in the queue with a dashed border and status draft
- **AND** no CLI is started for it and its activity log is empty

#### Scenario: Opening a draft
- **WHEN** you click a draft in the queue
- **THEN** the composer holds its message and picks and shows "Editing draft <title>"

### Requirement: Saving or queueing a loaded draft replaces it
While a draft is loaded, "Save draft" SHALL replace it with a new draft in the same place in the queue, and Queue SHALL replace it with a pending task at the back of the queue. Replacing a task that is not a draft SHALL be refused with 409. A draft queued from a GitHub issue SHALL keep its issue source.

#### Scenario: Queueing a draft
- **GIVEN** a draft is loaded into the composer
- **WHEN** you press Queue
- **THEN** the draft is gone and one pending task with the composer's content is at the back of the queue

#### Scenario: Replacing a task that isn't a draft
- **WHEN** `POST /api/tasks` names a pending task as the draft it replaces
- **THEN** it answers 409 "… is not a draft." and nothing changes

### Requirement: Deleting a draft leaves no record
Discarding a draft SHALL remove it from the queue and SHALL NOT add anything to History or activity.

#### Scenario: A draft is discarded
- **WHEN** you discard a draft after confirming "Deletes the draft. It never ran, so nothing is kept in History."
- **THEN** it leaves the queue and History has no entry for it

### Requirement: Queue grouped by status
The Queue list SHALL show pinned tasks first, then running tasks, then pending, then needs-review, with the answered ones (`task-review` › Answered tasks) after the others, then every other status (interrupted, drafts), each group in queue order. The grouping SHALL only change the view: the stored order and which task runs next SHALL NOT change.

#### Scenario: A pending task above a review task
- **GIVEN** the stored order is [needs-review A, pending B, running C, draft D]
- **WHEN** the Queue page shows the list
- **THEN** the rows read C, B, A, D
- **AND** the stored queue order is still A, B, C, D

#### Scenario: Answered after review
- **GIVEN** the stored order is [answered A, review B, draft C]
- **WHEN** the Queue page shows the list
- **THEN** the rows read B, A, C

#### Scenario: A pinned task is listed first
- **GIVEN** the stored order is [running A, needs-review B, pinned needs-review C]
- **WHEN** the Queue page shows the list
- **THEN** the rows read C, A, B

### Requirement: Reorder pending tasks by dragging
The system SHALL let you drag pending tasks to reorder them (`PUT /api/tasks/order`); only pending tasks move and every other task keeps its place; a pending task on a hidden repo keeps its place, a shown pending task left out of the new order SHALL be put after the listed ones, and the new order decides which pending task runs next. Dragging SHALL be off while a search, status or repo filter is active or the list is sorted by Latest. A failed save SHALL put the list back as it was.

#### Scenario: Moving a pending task up
- **WHEN** you drag the third pending task above the first
- **THEN** it is the next pending task the scheduler considers

#### Scenario: A pending task left out
- **WHEN** the order sent lists pending tasks B and A but not shown pending task C
- **THEN** the pending tasks run in the order B, A, C

#### Scenario: Dragging while searching
- **WHEN** the search box holds text, or a status or repo is ticked
- **THEN** no row has a drag handle that moves it

#### Scenario: Dragging while sorted by Latest
- **WHEN** Latest is on
- **THEN** no row has a drag handle that moves it

### Requirement: Empty and loading queue
Until the queue has loaded the list SHALL say "Connecting…"; an empty queue SHALL say "Nothing queued." with "Write a task below. It runs on the first free account in the repo's chain."

#### Scenario: Empty queue
- **WHEN** the queue has no task
- **THEN** the list says "Nothing queued."

### Requirement: Search the queue
The Queue page SHALL have a search box that filters the queue in the browser: a task is shown when every word of the query (case-insensitive) appears in its title, message, id, status ("answered" for an answered task), current account, queued reply, or the id or name of its repo or other repos. With nothing matching it SHALL say "No task matches your search."

#### Scenario: Two words
- **WHEN** you search "login api"
- **THEN** only tasks whose fields together contain both "login" and "api" are listed

#### Scenario: Search by repo name
- **WHEN** you search the display name of a repo
- **THEN** every task in that repo, as main or other repo, is listed

### Requirement: Status filter
Under the search box the Queue page SHALL show a Status dropdown listing All, Pinned, Running, Pending, Review, Answered, Interrupted and Draft, each with its count in the whole queue. Several can be ticked, and the menu SHALL stay open while ticking; the list SHALL then show the tasks that match any of them (Pinned = pinned tasks, whatever their status). Ticking All, or unticking the last one, SHALL list every task. The pick SHALL NOT be remembered.

#### Scenario: Picking Review
- **WHEN** you tick "Review"
- **THEN** only needs-review tasks that are neither answered nor pinned are listed and the dropdown names Review
- **AND** unticking it lists every task

#### Scenario: Picking two statuses
- **WHEN** you tick "Review" and "Answered"
- **THEN** tasks with either status are listed and the dropdown says 2 are picked

#### Scenario: Picking Pinned
- **GIVEN** two pinned needs-review tasks and one needs-review task that isn't pinned
- **WHEN** you tick "Pinned", which shows 2
- **THEN** only the two pinned tasks are listed

### Requirement: The Review and Answered filters leave out pinned tasks
The Review and Answered filters SHALL list and count only tasks that aren't pinned. A pinned task SHALL keep its status and badge, and stay listed under All and Pinned.

#### Scenario: A pinned task under Review
- **GIVEN** two pinned needs-review tasks and one needs-review task that isn't pinned
- **WHEN** you tick "Review", which shows 1
- **THEN** only the task that isn't pinned is listed
- **AND** the pinned ones keep their "review" status badge under All and Pinned

### Requirement: Queue rows
Each queue row SHALL show the task's title, status badge, repo name (with "+N" for other repos), current account, number of ticked prompts, invoked skills, number of attached files and queued time, plus "Reply queued: …" while a reply waits. The panel header SHALL show the number of tasks in the queue.

#### Scenario: A cross-repo task with a file
- **WHEN** a task on repo "web" with one other repo and one attached file is listed
- **THEN** its row shows "web +1" and "1 file"

### Requirement: Selecting tasks in the queue
Clicking a non-draft row SHALL open its task view beside the list; with nothing selected the running task SHALL be selected. When the open task leaves the queue, the next remaining non-draft task in line (or the one before it, when it was last) SHALL open, or the empty placeholder when none is left.

#### Scenario: The open task is marked finished
- **GIVEN** task B is open and C is below it
- **WHEN** B is marked finished
- **THEN** C's task view opens

### Requirement: Task facts table
The open task view SHALL show the task's facts under its title as a two-column table: one row per fact, the label in a narrow left column and the value in the right column. The facts, in order: repo, also (other repos), account, override, model, effort, mode (unless auto), started on (the checkout), old branch (with no checkout), from (the issue, as a link), id. Model and effort SHALL always have a row; any other fact only when set. The table SHALL keep its two columns on every window width.

#### Scenario: Facts of a task with an override
- **GIVEN** a task with repo "my-ai-slaves", account "personal_claude" and an account override "work"
- **WHEN** its task view is open
- **THEN** the facts under the title show a table with a "repo" row, an "account" row and an "override" row, each label beside its value

#### Scenario: A fact that is not set
- **GIVEN** a task with no account override and no issue source
- **WHEN** its task view is open
- **THEN** the table has no "override" or "from" row

### Requirement: Long facts wrap in the task facts table
A value in the task facts table SHALL wrap onto more lines when it is longer than its column and SHALL NOT be cut off with an ellipsis, so its full text stays readable without sideways scrolling.

#### Scenario: A long id wraps
- **GIVEN** a task whose id is longer than the width of its value column
- **WHEN** its task view is open in a 320 px wide window
- **THEN** the id wraps onto more lines and its full text is readable, with nothing cut off and no sideways scrolling

### Requirement: Edit a task as a draft
A queue row's Edit button SHALL be offered for a pending, running or interrupted task with no replies and no queued reply; a needs-review task's row SHALL NOT offer it. Editing SHALL stop a running task first, record the task as discarded (its record stays in History), and put a new draft in its place with the same message, repos, prompts, files, account, model, effort, mode, skills and issue source, opened in the composer. The repo SHALL be left as it is.

#### Scenario: Editing a running task
- **WHEN** you click Edit on a running task
- **THEN** its run is stopped, a draft with its message takes its place in the queue and opens in the composer
- **AND** History lists the old task as discarded with "Stopped and taken back to the composer to edit"

#### Scenario: A task waiting for review
- **WHEN** a needs-review task with no replies is listed
- **THEN** its row offers no Edit button

#### Scenario: A task with replies
- **WHEN** `POST /api/tasks/:id/edit` is called for a task that has a reply
- **THEN** it answers 409 "This task already has replies. Reply to it instead, or discard it."

#### Scenario: Still stopping
- **WHEN** Edit is called while the task's stopped run has not ended yet
- **THEN** it answers 409 "The task is still stopping. Try again in a moment."

#### Scenario: Editing a draft
- **WHEN** Edit is called on a draft
- **THEN** the same draft is returned unchanged

### Requirement: Cancel a task before it runs
The system SHALL let a pending task that has not run be cancelled through the API (`POST /api/tasks/:id/cancel`): it leaves the queue and is recorded as cancelled ("Cancelled before it ran."), so History lists it as cancelled. Cancel on a task that is neither pending nor running SHALL answer 409.

#### Scenario: Cancelling a waiting task through the API
- **WHEN** a pending task that never ran is cancelled through the API
- **THEN** it leaves the queue and History lists it as cancelled

#### Scenario: Cancelling a review task
- **WHEN** cancel is called on a needs-review task
- **THEN** it answers 409 "Only pending or running tasks can be cancelled (this one is needs-review)."

### Requirement: The page discards pending tasks instead of cancelling
The page SHALL NOT offer cancel for a pending task: its row and view offer Discard, which records it as discarded. The page SHALL use cancel only for Stop on a running task (`task-run` › Cancel a running task) and to cancel a queued reply (`task-review` › Cancel a queued reply).

#### Scenario: Removing a waiting task from the page
- **WHEN** you discard a pending task that never ran from its row
- **THEN** History lists it as discarded, not cancelled

### Requirement: A task's files go when it leaves the queue
When a task leaves the queue (marked finished, discarded, failed, cancelled), the system SHALL delete its message's and replies' attached files on this computer and on its repos' SSH hosts, except files still used by another task in the queue, a saved prompt or a repo prompt. A failed delete SHALL NOT fail the action that removed the task.

#### Scenario: Task marked finished
- **WHEN** a task with an attached screenshot is marked finished and nothing else uses the file
- **THEN** the screenshot is deleted here and on the repo's SSH host

#### Scenario: File still used
- **WHEN** the file is also a saved prompt's screenshot
- **THEN** it is kept

### Requirement: Row actions by status
A queue row SHALL offer only what its status allows: Edit (see above), Stop for running, Resume for a task you paused, cancel a queued or waiting reply (`task-review` › Cancel a queued reply), Retry for interrupted, Pin for needs-review, Mark as finished for needs-review and interrupted, and Discard (after a confirmation) for all. A pinned row SHALL offer only Unpin, plus Stop and cancel the queued reply when its status allows (see A pinned task is locked).

#### Scenario: A pending task's row
- **WHEN** a pending task with no queued reply is listed
- **THEN** its row offers Edit and Discard only

#### Scenario: A review task's row
- **WHEN** a needs-review task that isn't pinned is listed
- **THEN** its row offers Pin, Mark as finished and Discard

#### Scenario: A pinned task running a reply
- **GIVEN** a pinned task running a reply
- **THEN** its row offers Unpin and Stop

#### Scenario: A paused task's row
- **WHEN** a task you paused is listed
- **THEN** its row offers Resume, Edit and Discard

### Requirement: Queueing a draft from its row
A draft's queue row SHALL offer a Queue button that queues the draft as it was saved, the same as loading it into the composer and pressing Queue (same checks, same result, as `Saving or queueing a loaded draft replaces it` defines), without opening it. The draft loaded in the composer SHALL NOT offer it: the composer's own Queue sends it with any unsaved edits. Queueing a task that is not a draft SHALL be refused with 409.

#### Scenario: Queueing a draft from its row
- **GIVEN** a draft in the queue
- **WHEN** you press the Queue button on its row
- **THEN** the draft is gone and one pending task with the draft's message, repos, prompts, files, account, model, effort, mode and issue source is at the back of the queue

#### Scenario: The loaded draft has no row button
- **GIVEN** a draft is loaded into the composer
- **THEN** its row offers no Queue button

#### Scenario: Queueing a task that isn't a draft
- **WHEN** `POST /api/tasks/:id/queue` names a pending task
- **THEN** it answers 409 "… is not a draft." and nothing changes

### Requirement: Pin a review task
A needs-review task's queue row and task view SHALL offer Pin, which pins the task (`POST /api/tasks/:id/pin` with `pinned: true`); a pinned task's row and view SHALL offer Unpin in its place. Pinning a task that is not needs-review SHALL be refused with 409 "Only a task waiting for review can be pinned."; unpinning SHALL be allowed in any state. The pin SHALL be kept on the task in the queue file, so it survives restarts.

#### Scenario: Pinning a review task
- **GIVEN** a needs-review task
- **WHEN** you press Pin on its row
- **THEN** it is pinned, and stays pinned after the app restarts

#### Scenario: Pinning a pending task
- **WHEN** `POST /api/tasks/:id/pin` with `pinned: true` names a pending task
- **THEN** it answers 409 "Only a task waiting for review can be pinned." and nothing changes

### Requirement: A pinned row shows its pin once
A pinned task's row SHALL show the pin once: its Pin button stays in place, filled in coral, and pressing it unpins. There SHALL be no second pin mark beside the status.

#### Scenario: A pinned row
- **GIVEN** a pinned needs-review task
- **THEN** its row shows a single filled pin, and pressing it unpins the task

### Requirement: A pinned task is locked
While a task is pinned the system SHALL refuse to edit it as a draft, discard it, mark it finished or retry it, each with 409 "This task is pinned. Unpin it first.", and the page SHALL NOT offer those actions (no Edit, Discard, Mark as finished or Retry). A pinned task SHALL still take replies (`task-review` › Reply to a task on the queue) and stay pinned while they run and after. Its output, diff and history SHALL stay readable. After Unpin every action its status allows SHALL be offered again.

#### Scenario: Discarding a pinned task
- **GIVEN** a pinned task
- **WHEN** `POST /api/tasks/:id/discard` is called with the confirmation
- **THEN** it answers 409 "This task is pinned. Unpin it first." and the task stays on the queue

#### Scenario: A pinned task's actions
- **GIVEN** a pinned needs-review task
- **THEN** its row offers only Unpin, and its task view shows the reply box but no Mark as finished or Discard button

#### Scenario: Replying to a pinned task
- **GIVEN** a pinned needs-review task
- **WHEN** you send a reply
- **THEN** the task is pending with the reply queued, still pinned and listed first, and stays pinned once the reply has run

#### Scenario: Unpinning
- **WHEN** you unpin the task
- **THEN** its row offers Pin, Mark as finished and Discard again

### Requirement: Pause queue button
The Queue panel header SHALL show a "Pause queue" button next to the task count that pauses the queue (`task-run` › Pause the queue). While the queue is paused the button SHALL read "Resume queue" and resume it, and the header SHALL mark the queue as paused. The button SHALL be disabled while its request is in flight, and a failed request SHALL leave the state as it was and show the error.

#### Scenario: Pausing from the header
- **WHEN** you click "Pause queue"
- **THEN** the queue is paused, the running tasks show as pending with their output kept, and the button reads "Resume queue"

#### Scenario: Resuming from the header
- **WHEN** you click "Resume queue"
- **THEN** the queue runs again and the button reads "Pause queue"

### Requirement: Closing the loaded draft empties the composer
Closing the loaded draft SHALL keep the saved draft unchanged and SHALL empty the composer: the message, files and bound saved prompts are cleared (unsaved edits are dropped), each repo's default prompts are ticked again and the mode returns to Auto. The repo, account, model and effort picks SHALL stay.

#### Scenario: Closing the loaded draft
- **GIVEN** a draft with a message, a file and a saved prompt is loaded and you have edited the message
- **WHEN** you press the close button on "Editing draft <title>"
- **THEN** the message box is empty, no file or saved prompt is attached and the mode is Auto
- **AND** the draft is still in the queue with the content it was saved with

#### Scenario: Opening the draft again after closing it
- **GIVEN** you edited a loaded draft's message and closed it without saving
- **WHEN** you click the draft in the queue again
- **THEN** the composer holds the saved message, not the dropped edit

### Requirement: Account picker lists only used subscriptions
The composer's account picker SHALL list only the subscriptions Settings lists (`subscriptions` › Settings lists only accounts a usable repo uses), plus the one already picked. When that leaves none that can take the task, it SHALL list every subscription that can.

#### Scenario: Unused subscriptions are left out
- **GIVEN** `dev-claude` is only in the chain of an unreachable repo and `gemini` is in no chain
- **WHEN** you open the Account picker
- **THEN** neither `dev-claude` nor `gemini` is listed

#### Scenario: A loaded draft keeps its unused subscription
- **WHEN** you load a draft whose account override is `gemini`, which no usable repo uses
- **THEN** `gemini` is listed and picked

### Requirement: Sort the queue by latest
Beside the dropdowns the Queue page SHALL have a "Latest" toggle. While it is on, the list SHALL show every task (any status, pinned or not) ordered by the last time you sent something on it (when it was queued, or its latest reply if later), newest first, ties in queue order. Turning Latest on SHALL set Status back to All; ticking a status or clicking Latest again SHALL turn it off. Search and the repo filter SHALL still apply. The sort SHALL only change the view and SHALL NOT be remembered.

#### Scenario: Finding the last thing you did
- **GIVEN** task A was queued at 09:00, task B at 10:00, and you replied to A at 11:00
- **WHEN** you click "Latest"
- **THEN** the rows read A, B
- **AND** the stored queue order is unchanged

#### Scenario: Latest ignores the status chip
- **GIVEN** "Review" is ticked
- **WHEN** you click "Latest"
- **THEN** tasks of every status are listed, newest first, and Status is back to All

#### Scenario: Latest in one repo
- **GIVEN** the repo "web" is ticked
- **WHEN** you click "Latest"
- **THEN** only the tasks of "web" are listed, newest first

#### Scenario: Picking a chip ends the sort
- **GIVEN** Latest is on
- **WHEN** you tick "Pending"
- **THEN** only pending tasks are listed in the grouped order and Latest is off

### Requirement: Clear the queue filter
While a status or repo is ticked or Latest is on, a "Clear" button SHALL show beside them; clicking it SHALL untick every
status and repo and turn Latest off, leaving the search box as it is.

#### Scenario: Clearing a picked chip
- **GIVEN** "Interrupted" and the repo "web" are ticked
- **WHEN** you click "Clear"
- **THEN** every task is listed in the grouped order and "Clear" is gone

### Requirement: Task facts show the model and effort that ran
The "model" fact SHALL be the model the CLI reported when the task's latest run started; before any run reported one it SHALL be the task's picked model, else "default". The "effort" fact SHALL be the task's picked effort, else "default".

#### Scenario: The model that ran
- **GIVEN** a task that picked model "opus" and effort "high", whose latest run reported model "claude-opus-5-5"
- **WHEN** its task view is open
- **THEN** the "model" row shows "claude-opus-5-5" and the "effort" row shows "high"

#### Scenario: Nothing picked and nothing run yet
- **GIVEN** a pending task with no model and no effort picked
- **WHEN** its task view is open
- **THEN** the "model" row and the "effort" row each show "default"

### Requirement: Long-run question in the task view
The task view SHALL show, above the live output of a task asking after 20 minutes (`task-run` › Long-run check), the question "Still running after <time>. Keep it going, or pause it so the next task can start?" with "Keep running" and "Pause and run next", inline (no toast or banner elsewhere). The buttons SHALL be disabled while their request is in flight, and a failed request SHALL keep the question and show the error under it. A task you paused SHALL show "Resume" in its view.

#### Scenario: Asking task
- **GIVEN** a task asking after 20 minutes
- **WHEN** you open it
- **THEN** its view shows the question with "Keep running" and "Pause and run next"

#### Scenario: Paused task
- **WHEN** you open a task you paused
- **THEN** its view offers "Resume"

### Requirement: What the queue's filters say
A closed Status or Repo dropdown SHALL say what is ticked: the one status or repo, or how many. With tasks queued but none matching the filters the list SHALL say "No task matches these filters."

#### Scenario: Nothing matches
- **GIVEN** no task is interrupted
- **WHEN** you tick "Interrupted"
- **THEN** the dropdown reads "Status: Interrupted" and the list says "No task matches these filters."

### Requirement: Filter the queue by repo
The Queue page SHALL have a Repo dropdown beside the Status one, listing every repo the queue's tasks use (as main or other repo, "No repository" included) by name with its number of tasks. Several repos can be ticked; the list SHALL then show only tasks that use any of them, and with none ticked every task. It SHALL combine with search, Status and Latest, and SHALL NOT be remembered.

#### Scenario: Two repos
- **GIVEN** tasks on repos "web", "api" and "docs"
- **WHEN** you tick "web" and "api"
- **THEN** only the tasks of those two repos are listed

#### Scenario: A cross-repo task
- **GIVEN** a task on "web" with "api" as its other repo
- **WHEN** you tick only "api"
- **THEN** the task is listed

### Requirement: Status colours in the Status filter
Each status in the Status dropdown SHALL show a dot and its name in the colour of that status's badge in the list. Pinned, which is not a status, SHALL be neutral; Pending's dot SHALL be hollow, so it differs from Draft's. The closed dropdown SHALL show the dot of every ticked option next to what it says is ticked. All SHALL have no dot. The colour SHALL never be the only sign: the names and counts stay.

#### Scenario: Finding a status by colour
- **GIVEN** the list shows a task with a green "review" badge
- **WHEN** you open the Status dropdown
- **THEN** "Review" has a dot and a name in that same green

#### Scenario: Closed with two statuses ticked
- **WHEN** you tick "Review" and "Interrupted" and close the dropdown
- **THEN** it says 2 are picked and shows a green dot and a red dot

#### Scenario: Nothing ticked
- **WHEN** no status is ticked
- **THEN** the closed dropdown shows no dot

### Requirement: Adding a draft to the backlog from its row
A draft's queue row SHALL offer "Add to backlog", which moves the draft to its repo's backlog (`repo-backlog`). The draft loaded in the composer and a draft with no repository SHALL NOT offer it.

#### Scenario: Adding a draft to the backlog
- **WHEN** you press "Add to backlog" on a draft's row
- **THEN** the row leaves the queue and the draft is in its repo's Backlogs tab

#### Scenario: The loaded draft
- **GIVEN** a draft is loaded into the composer
- **THEN** its row offers no "Add to backlog" button
