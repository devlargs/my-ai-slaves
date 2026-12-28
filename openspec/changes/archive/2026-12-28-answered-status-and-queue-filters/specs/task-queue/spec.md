## RENAMED Requirements

- FROM: `### Requirement: Status chips`
- TO: `### Requirement: Status filter`
- FROM: `### Requirement: The Review chip leaves out pinned tasks`
- TO: `### Requirement: The Review and Answered filters leave out pinned tasks`

## ADDED Requirements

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

## MODIFIED Requirements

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
