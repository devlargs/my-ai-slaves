## ADDED Requirements

### Requirement: Repo tab counts and narrow screens
The Repo prompts, Scripts and Backlogs tabs SHALL show how many the repo has where there is room (from 640 px wide). Every tab SHALL be reachable from 320 px wide.

#### Scenario: Backlog count
- **WHEN** the user opens repo `app`, which has 3 backlog items, in a wide window
- **THEN** its Backlogs tab is marked 3

#### Scenario: Narrow window
- **WHEN** the window is 320 px wide
- **THEN** the tabs show no counts and the row scrolls sideways to the ones that don't fit

## MODIFIED Requirements

### Requirement: Remove a repository
The user SHALL be able to remove a repo after confirming. Removing SHALL unregister it, delete its repo prompts file, and stop its running scripts, and SHALL NOT touch the repository on disk. A repo used by any task on the queue or in a backlog (as main or other repo) SHALL NOT be removed; the refusal SHALL list those tasks.

#### Scenario: Remove
- **WHEN** the user removes a repo with no queued tasks
- **THEN** it disappears from the app, its prompts are deleted and its folder is unchanged

#### Scenario: Tasks still queued
- **WHEN** the user removes a repo that has a pending task
- **THEN** removal is refused, naming the task and its status, and its running scripts keep running

#### Scenario: Items still in the backlog
- **WHEN** the user removes a repo that has a backlog item
- **THEN** removal is refused, naming the item as backlog and pointing to the Backlogs tab

### Requirement: Tabs on an opened repo
An expanded repo card SHALL show one of five tabs at a time: Repo prompts, Scripts, Backlogs (`repo-backlog`), GitHub issues and Settings (name, labels, base branch, account chain, committer and, for a local repo, its folder). Repo prompts SHALL be picked first. Switching tabs SHALL keep unsaved edits. A field that is saved with a button SHALL show that button only while the field differs from what is saved.

#### Scenario: Open a repo
- **WHEN** the user opens repo `app`, which has 2 repo prompts
- **THEN** its card shows the Repo prompts tab, marked 2, with the prompts, and none of the other tabs' settings

#### Scenario: Unsaved edit survives a tab switch
- **WHEN** the user types a new name in Settings without saving, looks at Scripts and comes back to Settings
- **THEN** the typed name is still in the field with its Save button

#### Scenario: Nothing to save
- **WHEN** the user opens the Settings tab and changes nothing
- **THEN** no Save button shows next to the name or the base branch
