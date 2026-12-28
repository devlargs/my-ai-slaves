## ADDED Requirements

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
