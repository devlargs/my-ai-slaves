# repo-backlog Specification

## Purpose

Keeping drafts meant for later on their repo, off the Queue page, until you want them back.

## Requirements

### Requirement: Backlog items are drafts kept off the Queue page
The system SHALL let a draft be put in the backlog of its main repo (`POST /api/tasks/:id/backlog` with `backlog: true`). It SHALL stay a draft with everything it was saved with, SHALL survive restarts, and SHALL NOT run. The Queue page SHALL NOT list it or include it in any of its counts, and the sidebar's queue count SHALL leave it out.

#### Scenario: A draft goes to the backlog
- **GIVEN** a draft on repo `app` in the queue
- **WHEN** it is added to the backlog
- **THEN** the Queue page no longer lists or counts it
- **AND** it is in `app`'s backlog, also after the app restarts

### Requirement: Only a repo's draft can go to the backlog
Adding a task that is not a draft SHALL be refused with 409 "Only a draft can be added to the backlog.", and a draft with no repository with 409 "A draft with no repository has no backlog to go to.".

#### Scenario: Adding a task that isn't a draft
- **WHEN** `POST /api/tasks/:id/backlog` with `backlog: true` names a pending task
- **THEN** it answers 409 "Only a draft can be added to the backlog." and nothing changes

### Requirement: Backlogs tab
An opened repo's Backlogs tab SHALL list the backlog items whose main repo it is, each with its title, its saved message (shown on request), when it was saved and how many prompts and files it has. With none it SHALL say so and how to add one. It SHALL follow changes live, and SHALL stay usable while the repo is unreachable.

#### Scenario: Reading the backlog
- **GIVEN** repo `app` has 2 backlog items and repo `web` has 1
- **WHEN** you open `app`'s Backlogs tab
- **THEN** it lists `app`'s 2 items only, and opening one shows its whole message

#### Scenario: Empty backlog
- **WHEN** you open the Backlogs tab of a repo with no backlog
- **THEN** it says nothing is there and that a draft on the Queue page can be added

### Requirement: Move to drafts
Each backlog item SHALL offer "Move to drafts" (`backlog: false`), which puts it back on the Queue page as a draft with the message, repos, prompts, files, account, model, effort, mode and issue source it was saved with.

#### Scenario: Moving an item back
- **WHEN** you press "Move to drafts" on a backlog item
- **THEN** it leaves the Backlogs tab and is listed on the Queue page as a draft with its content unchanged

### Requirement: Discarding a backlog item
Each backlog item SHALL offer Discard, which deletes it after confirming and keeps no record, as `task-queue` › Deleting a draft leaves no record defines.

#### Scenario: An item is discarded
- **WHEN** you discard a backlog item and confirm
- **THEN** it leaves the Backlogs tab and History has no entry for it
