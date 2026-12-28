# task-history Specification

## Purpose

The History page: every task that has left the queue, listed and searched page by page, shown read-only with the queue's Live, Diff and History tabs, and brought back to the queue by a reply or Back to queue.

## Requirements

### Requirement: What History lists
History SHALL list every task whose activity log has an ending and that is not on the queue now, newest ending first, each with its outcome: done (marked finished, or kept / pushed by older versions), discarded, failed or cancelled. Drafts SHALL NOT appear (they are never logged), nor SHALL chats from the old Ask page that an older version logged with `ask_…` ids. Tasks on a hidden repo follow `visibility`.

#### Scenario: A task is marked finished
- **WHEN** a needs-review task is marked finished
- **THEN** it appears at the top of History as done

#### Scenario: A failed first run
- **WHEN** a task's first run fails
- **THEN** it leaves the queue and History lists it as failed

#### Scenario: An old Ask page chat in the log
- **WHEN** the activity log holds an ended entry whose task id starts with `ask_`
- **THEN** History does not list it

#### Scenario: A task back on the queue
- **WHEN** an ended task is put back on the queue
- **THEN** it is no longer listed in History until it ends again

### Requirement: Paged history
`GET /api/history?offset=&limit=` SHALL return one page of History with the total count and where the next page starts (none at the end); `limit` defaults to 50 and is capped at 500, and a negative or invalid offset counts as 0. The page SHALL show the first 50 and load the next 50 when the end of the list scrolls near, with a "Load more (N left)" button.

#### Scenario: Scrolling to the end
- **GIVEN** History has 120 tasks
- **WHEN** you scroll to the end of the first 50
- **THEN** the next 50 are added below and the button says "Load more (20 left)"

#### Scenario: Past the end
- **WHEN** `GET /api/history?offset=500&limit=10` is called on a History of 2 tasks
- **THEN** it answers an empty page with a total of 2 and no next page

### Requirement: Refresh keeps what is shown
The History page's Refresh (and coming back to the page) SHALL fetch again as many items as were already shown, rounded up to a page, so the list does not shrink back to the first page.

#### Scenario: Refresh after loading more
- **GIVEN** 100 items are shown
- **WHEN** you press Refresh
- **THEN** 100 items are fetched and shown again

### Requirement: Search History on the server
History's search box SHALL search on the server (`GET /api/history?q=`, at most 500 characters, a moment after typing stops): a task matches when every word of the query (case-insensitive) is in its title, message, repo id, repo name ("No repository" for a task without one), last account, branch, task id or outcome. Paging and the total SHALL apply to the matches. With none it SHALL say "No task matches your search."

#### Scenario: Searching by outcome and repo
- **WHEN** you search "discarded web"
- **THEN** only discarded tasks whose fields also contain "web" are listed, and the header count is their number

### Requirement: History rows
Each History row SHALL show the task's title, outcome badge, repo name, last account, the branch it started on and its end time; the header SHALL show the total. With nothing ended yet the list SHALL say "Finished, failed and discarded tasks show up here."

#### Scenario: A task that ran on a branch
- **WHEN** a task that started on `feature/x` with account "work" is listed
- **THEN** its row shows the repo, "work", `feature/x` and when it ended

### Requirement: Read-only task view in History
Selecting a History row SHALL open the task's title, id, queued and ended times, Back to queue, a reply box, the task message and the same Live, Diff and History tabs as the queue's task view, read-only: no Mark finished, Discard, Retry or Edit.

#### Scenario: Opening an ended task
- **WHEN** you click a History row
- **THEN** its view opens on the Live tab with Live, Diff and History tabs and no review buttons

### Requirement: Live output rebuilt from the activity log
For an ended task the server SHALL rebuild the Live output from its activity log: each run's prompt bubble (the first message or the reply, the repo and saved prompts' names, the skills) with its start time and a timer to the entry that ended that run, the agent's messages, tool calls (shown finished), file edits and warnings. A task with nothing logged SHALL show "No output was logged for this task."

#### Scenario: A task with a reply
- **GIVEN** a task that ran "COMMIT real work", got the reply "one more thing" and was marked finished
- **WHEN** its Live tab opens in History
- **THEN** it shows "COMMIT real work" then "one more thing" as your messages, with the agent's messages between and each prompt's run time

### Requirement: Diff of an ended task
History's Diff tab SHALL show what the task's own prompts changed, as the queue's diff does (`task-review`), including its older fallback for a task without recorded runs. A task that never ran SHALL answer 409 "This task never ran, so there is nothing to diff.". Unlike the queue, History SHALL offer the Diff tab for every task with a repository, Ask and Plan tasks included, and disable it only for a task with no repository.

#### Scenario: A Plan task in History
- **WHEN** an ended Plan task with a repository is opened in History
- **THEN** its Diff tab is enabled

#### Scenario: Diff after finishing
- **GIVEN** a finished task that changed `a.ts`, and later commits in the repo
- **WHEN** its Diff tab opens in History
- **THEN** it shows `a.ts` only

### Requirement: Reply from History resumes the logged session
A reply to an ended task SHALL put the same task back on the queue, rebuilt from its activity log (message, repo, other repos that still exist, prompts, model, effort, mode, skills, start checkout, issue source, and its subscription override when that account still exists and is shown), and resume the last session logged when it ended, sending only the reply. The earlier output SHALL stay above the reply's, and the page SHALL open the task in the Queue.

#### Scenario: Replying to a finished task
- **GIVEN** a task that finished with a logged session and was marked finished
- **WHEN** you send "one more change" from its History view
- **THEN** the task is pending on the queue with that reply, and its run resumes the logged session with only the reply
- **AND** the Queue page opens on it

### Requirement: Reply from History without a session
When no session was logged for an ended task, a reply SHALL put the task back on the queue with the reply as its message (with the reply's files and saved prompts), to run in a new session that gets the base and repo prompts like a first run, recorded as queued with "Reply from History, in a new session: …". The reply box SHALL say "Starts a new session in the queue."

#### Scenario: An older task with no session
- **WHEN** you reply "try again" to an ended task whose activity has no session
- **THEN** it is queued with "try again" as its message and runs as a first run

### Requirement: Reply box mode in History
The History reply box SHALL have the Mode picker defined in `task-modes` › Reply box mode picker, taking the task's mode from the last one logged.

#### Scenario: A planned task in History
- **GIVEN** an ended task whose last logged mode is plan
- **WHEN** its History reply box opens
- **THEN** its Mode picker is as `task-modes` defines it for a Plan task

### Requirement: Cancelling a reply sent from History
Cancelling a reply sent from History before it runs SHALL take the task off the queue again and put it back in History with the ending it had, logged with that ending and its session.

#### Scenario: Changed your mind
- **GIVEN** a discarded task got a reply from History that is still pending
- **WHEN** you cancel it
- **THEN** the task leaves the queue and History lists it as discarded again

### Requirement: Back to queue
Back to queue (`POST /api/tasks/:id/restore`) SHALL put the same task back on the queue with the status it had before it ended: needs-review after a finished run or while a reply waited, interrupted after a stopped or failed run or when discarded while running, pending only when it never ran. Only a pending one SHALL run again; the activity SHALL record "Back to queue from History, …" and the page SHALL open it in the Queue.

#### Scenario: A finished task
- **WHEN** you click Back to queue on a task that was marked finished after its run
- **THEN** it is on the queue as needs-review and no run starts

#### Scenario: A failed task
- **WHEN** you click Back to queue on a failed task
- **THEN** it is on the queue as interrupted, so it can be retried

#### Scenario: A task cancelled before it ran
- **WHEN** you click Back to queue on a task that was cancelled while pending
- **THEN** it is pending and runs as a first run

### Requirement: Files of a task brought back to run
A task brought back as pending SHALL keep each of its attached files still on this computer and run without the others, saying in its activity how many are gone; one with no message, no remaining files and no saved prompts SHALL be refused with 409.

#### Scenario: Its only file is gone
- **GIVEN** a cancelled, never-run task whose only content was an attached file that has since been deleted
- **WHEN** you click Back to queue
- **THEN** it answers 409 "This task's attached files are no longer on this computer and it has no message, so there is nothing to run."

### Requirement: Bringing back is refused when it can't run
Reply from History and Back to queue SHALL answer 409 "This task is already back in the queue." when it is on the queue, 404 for a task neither on the queue nor in History (or on a hidden repo), and 400 when the task would need to run and its repo has no account chain and it has no subscription override.

#### Scenario: Two clicks on Back to queue
- **WHEN** Back to queue is posted twice for the same task
- **THEN** the second answers 409 and the queue holds the task once

#### Scenario: An unknown task
- **WHEN** a reply is posted for a task id that is in neither the queue nor History
- **THEN** it answers 404

### Requirement: Filter History by repo
The History page SHALL have the queue's Repo dropdown (`task-queue` › Filter the queue by repo) under its search box. The server SHALL filter by each task's main repo (`GET /api/history?repo=<id>`, repeated for several) and combine it with the search; paging and the total SHALL apply to what is left. With nothing left it SHALL say "No task matches these filters."

#### Scenario: One repo
- **GIVEN** History has 30 tasks on "web" and 90 on "api"
- **WHEN** you tick "web"
- **THEN** only the tasks of "web" are listed and the header count is 30

#### Scenario: With a search
- **WHEN** you tick "web" and search "discarded"
- **THEN** only discarded tasks of "web" are listed

### Requirement: Repos listed in History's filter
The Repo dropdown SHALL list every main repo of History's tasks with its number of tasks, whatever is searched or ticked. A repo that was removed SHALL stay listed, by its id; a hidden one SHALL NOT be listed (`visibility`).

#### Scenario: A removed repo
- **WHEN** a repo with 3 tasks in History is removed
- **THEN** the dropdown still lists it, by its id, with 3

### Requirement: Mode of a task back from History
A task put back on the queue (Back to queue, or a reply sent without a mode) SHALL have the mode of its last run, not the mode it was first queued with.

#### Scenario: A plan that was carried out
- **GIVEN** a Plan task whose reply ran in Auto, marked finished
- **WHEN** you click Back to queue
- **THEN** its mode is Auto and its badge reads "review"
