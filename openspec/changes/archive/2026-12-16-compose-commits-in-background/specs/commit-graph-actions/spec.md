## MODIFIED Requirements

### Requirement: Compose commits with AI
The WIP panel's commit box SHALL offer "Compose commits with AI" next to "Commit options", enabled only when at least
one file is staged, no merge is in progress, no file is conflicted, no graph action is running and the AI isn't already
composing in that repo.

#### Scenario: Nothing staged
- **WHEN** the WIP panel shows unstaged files only
- **THEN** "Compose commits with AI" is disabled

#### Scenario: During a merge
- **WHEN** a merge is in progress
- **THEN** "Compose commits with AI" is disabled

## REMOVED Requirements

### Requirement: Composing queues a task
**Reason**: composing commits no longer goes through the queue; it runs in the background while the graph stays open.
**Migration**: see "Composing runs in the background" and "Graph locked while composing".

## ADDED Requirements

### Requirement: Composing runs in the background
Clicking "Compose commits with AI" SHALL run the AI in the background on that repo, outside the queue: no task is
created, nothing is added to the queue or History, and the graph stays open. The CLI SHALL get only a message asking it
to split the staged changes into logical commits, keep unstaged changes uncommitted, and not push, switch branches or
rewrite commits. It SHALL be refused with HTTP 409 while a task runs in the repo or the AI already composes there.

#### Scenario: Compose staged changes
- **WHEN** two files are staged and the user clicks "Compose commits with AI"
- **THEN** the AI commits them, the queue is unchanged and the graph stays open

#### Scenario: Task running in the repo
- **WHEN** a task is running in the repo and the user clicks "Compose commits with AI"
- **THEN** the server answers 409 and nothing runs

### Requirement: Composing uses the repo's account chain
Composing SHALL run on the first usable subscription of the repo's account chain on the repo's machine (hidden,
logged-out and limited ones skipped), as the repo's committer. When a subscription hits a usage limit it SHALL be marked
limited, and when its login is refused it SHALL be skipped, and the next one SHALL be tried. When none can run it, it
SHALL be refused with HTTP 400, and any failure SHALL show inline in the WIP panel.

#### Scenario: First subscription limited
- **WHEN** the chain's first subscription hits a usage limit while composing
- **THEN** it is marked limited and the next subscription in the chain composes the commits

#### Scenario: No subscription available
- **WHEN** every subscription in the repo's chain is limited or logged out
- **THEN** nothing runs and the WIP panel shows why

### Requirement: Graph locked while composing
While the AI composes commits in a repo, the graph SHALL show the overlay "Composing commits with AI…" and every button
in the graph (toolbar, refresh, right-click menus, the WIP panel) SHALL be unclickable until it ends; the graph SHALL
then be read again. Closing and reopening the graph while it composes SHALL show the overlay again. Every other graph
action in that repo SHALL be refused with HTTP 409 while it composes, and no queued task SHALL start in the repo until
it ends.

#### Scenario: Composing in progress
- **WHEN** the user clicks "Compose commits with AI"
- **THEN** the overlay says "Composing commits with AI…" and Pull, Push and Commit can't be clicked
- **AND** once the AI is done the overlay goes away and the new commits show in the graph

#### Scenario: Task waits for composing
- **WHEN** a task for the same repo is next in the queue while the AI composes
- **THEN** the task starts only after composing has ended
