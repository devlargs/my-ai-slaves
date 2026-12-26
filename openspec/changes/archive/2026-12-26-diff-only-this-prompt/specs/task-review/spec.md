## ADDED Requirements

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

## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: The diff since the task started
**Reason**: It also showed changes the task didn't make.
**Migration**: "The diff of a task's prompts"; tasks without recorded runs keep the old diff.
