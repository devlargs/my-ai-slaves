# repo-prompts Specification

## Purpose

Each registered repository keeps its own ordered list of named prompts, edited on the Repos page, from which every task
on that repo ticks the ones it sends; `default` prompts come pre-ticked.

## Requirements

### Requirement: One prompt list per repository
The system SHALL keep each repository's prompts as an ordered list in `.data/knowledge/<repo>.json`. Each prompt SHALL have a
readable id, a name, a body, a Default flag (off unless set) and saved files. Adding a repository SHALL create its blank
list, and removing a repository SHALL delete its list file.

#### Scenario: A new repository starts with no prompts
- **WHEN** a repository is registered
- **THEN** `.data/knowledge/<repo>.json` exists with an empty prompt list
- **AND** the Repos page shows "No prompts yet" with a button that opens the add form

#### Scenario: Removing a repository removes its prompts
- **WHEN** a repository is removed
- **THEN** its `.data/knowledge/<repo>.json` file is deleted

### Requirement: Adding a repo prompt
The system SHALL let you add a repo prompt with a name, a body, optional files and a Default switch from the repository's card
on the Repos page, following `prompt-library` › Rules shared by both prompt lists and Prompt names and sizes. The prompt
SHALL be added at the end of the list.

#### Scenario: Id from the name
- **WHEN** you add a repo prompt named "Frontend conventions"
- **THEN** it is stored last in the list with id `frontend-conventions`

### Requirement: The first prompt defaults to Default
The system SHALL pre-set the Default switch on the add form when the repository has no prompts yet, and leave it off when it
already has some.

#### Scenario: First prompt
- **WHEN** you open the add form on a repository with no prompts
- **THEN** the Default switch is on

#### Scenario: Later prompts
- **WHEN** you open the add form on a repository that already has a prompt
- **THEN** the Default switch is off

### Requirement: Editing a repo prompt
The system SHALL let you expand a repo prompt to edit its name, body and files, saved with Save or Cmd/Ctrl+S, with an
"unsaved" badge while edits are not saved and a full-window editor for the body, following `prompt-library` › Rules shared by
both prompt lists.

#### Scenario: Unsaved edits are marked
- **WHEN** you change a repo prompt's body without saving
- **THEN** its row shows an "unsaved" badge and Save is enabled

### Requirement: Default flag toggled in place
The system SHALL show a Default switch on each repo prompt's row that saves at once when flipped, without opening the prompt.

#### Scenario: Make a prompt default
- **WHEN** you flip a repo prompt's Default switch on
- **THEN** it is saved as a default prompt and comes pre-ticked on new tasks for that repo

### Requirement: Reordering repo prompts
The system SHALL let you drag repo prompts into a new order, and that order SHALL be the order ticked repo prompts are sent in.
If saving the order fails, the list SHALL go back to its previous order.

#### Scenario: Drag sets the send order
- **WHEN** you drag "Backend" above "Repo rules" and both are ticked on a task
- **THEN** the task sends "Backend" before "Repo rules"

### Requirement: Deleting a repo prompt
The system SHALL delete a repo prompt only after a confirmation that says tasks already queued with it won't send it.

#### Scenario: Confirmed delete
- **WHEN** you click delete on a repo prompt and confirm "Delete prompt"
- **THEN** it leaves the repository's list

### Requirement: Default prompts are pre-ticked in the composer
The system SHALL pre-tick a repository's default prompts in the composer's Prompts picker when that repository becomes one of
the task's repos, and list each repository's prompts in its own section (main repo first) with a "default" mark. What the
picker goes back to after queueing is `task-queue` › Composer picks after queueing.

#### Scenario: Picking a repo ticks its defaults
- **WHEN** you pick a repository whose list has "Repo rules" (default) and "Frontend" (not default)
- **THEN** the Prompts picker shows "Repo rules" ticked and "Frontend" unticked
- **AND** "Repo rules" appears as a chip under the message

### Requirement: Ticking repo prompts per task
The system SHALL store on the task the repo prompts ticked for it, kept in the list's order whatever order they were ticked in,
and send only those. A task queued with an empty selection SHALL send no repo prompt. Unknown ids and a missing selection
follow `prompt-assembly` › Default repo prompts when none are given.

#### Scenario: Ticked in reverse
- **WHEN** a task is queued with repo prompts `backend` then `repo-rules`, and the list order is `repo-rules`, `frontend`, `backend`
- **THEN** the task stores `repo-rules`, `backend` and the unticked `frontend` is not sent

#### Scenario: Nothing ticked
- **WHEN** a task is queued with no repo prompts ticked
- **THEN** its prompt has no repo prompt layer

### Requirement: Deleted prompts drop out of the composer
The system SHALL refetch a repository's prompts each time the Prompts picker opens and untick any prompt no longer in the list, so
a task is never sent with a deleted id.

#### Scenario: Deleted elsewhere
- **WHEN** a ticked repo prompt is deleted on the Repos page and you open the composer's Prompts picker
- **THEN** that prompt is no longer listed or ticked

### Requirement: Older single base prompt migrated
The system SHALL read an older knowledge file holding one `basePrompt` string as a list with one prompt, id `base-prompt`, name
"Base prompt", ticked by default; a blank one SHALL become an empty list. The next change to the list SHALL save it in the new
shape without `basePrompt`.

#### Scenario: Old file
- **WHEN** `knowledge/web.json` holds `{ "repo": "web", "basePrompt": "USE PNPM" }`
- **THEN** the repo's prompts are one default prompt "Base prompt" with body "USE PNPM"
- **AND** after a prompt is added the file has a `prompts` list and no `basePrompt`

### Requirement: Global base prompt is not part of the repo list
The system SHALL keep the global base prompt in Settings (see the `settings` capability), not in any repository's list; the
repo prompts section on the Repos page SHALL say its prompts are sent in list order after the global base prompt.

#### Scenario: Repos page note
- **WHEN** you open a repository's card on the Repos page
- **THEN** the "Repo prompts" section says default ones come pre-ticked and that they are sent in this order after the global base prompt
- **AND** it names the file they are stored in, `.data/knowledge/<repo>.json`

### Requirement: Repo prompts readable while the repo is unreachable
While a repo is unreachable its "Repo prompts" section SHALL NOT be dimmed or locked with the rest of its settings: each
prompt SHALL still open to show its full text and files, so they can be read (and the text selected and copied) from any
computer. The section SHALL be read-only meanwhile: no Add prompt, no reordering, no editing its name, text or files, no
Save, no Default switch and no Delete; a default prompt SHALL show a "Default" mark instead of the switch.

#### Scenario: Read a prompt of an unreachable repo
- **GIVEN** a repo is unreachable on this computer
- **WHEN** the user opens one of its repo prompts
- **THEN** its full text and files show and can be read, but cannot be changed or saved

#### Scenario: Nothing to change while unreachable
- **GIVEN** a repo is unreachable on this computer
- **THEN** its "Repo prompts" section offers no Add prompt, drag handle, Default switch or Delete

#### Scenario: Back again
- **WHEN** the repo becomes reachable again
- **THEN** its repo prompts can be edited as before
