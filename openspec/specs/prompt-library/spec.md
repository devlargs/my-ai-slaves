# prompt-library Specification

## Purpose

The saved prompt library holds reusable named prompts, managed on the Prompts page, that you bind to any task message or
reply so their text and screenshots are sent with it.

## Requirements

### Requirement: Saved prompts stored in library order
The system SHALL keep saved prompts in `.data/prompts.json` as an ordered list; each has a readable id, a name, a body and saved
files. The list order is the library order: a new prompt SHALL be added at the end, and bound prompts SHALL be sent in that
order. The order SHALL be changeable only through the API (`PUT /api/prompts/order`); the Prompts page has no reorder control.

#### Scenario: Order follows adding
- **WHEN** you add "Analyze Jira ticket" and then "Plan first"
- **THEN** `prompts.json` lists "Analyze Jira ticket" before "Plan first"
- **AND** a task binding both sends "Analyze Jira ticket" first

### Requirement: Prompts page lists the library by name
The system SHALL show the Prompts page's list sorted by name (ignoring case, numbers in numeric order), each row with its name,
the first line of its body ("(empty)" when blank) and its file count, and an empty state suggesting a first prompt when the
library is empty. The page's description SHALL say saved prompts are sent as written, after the base prompts and before the
message, in the order they were added, with their screenshots.

#### Scenario: Display order differs from send order
- **WHEN** the library holds "Zeta" then "Alpha" in that order
- **THEN** the Prompts page shows "Alpha" above "Zeta"
- **AND** a task binding both still sends "Zeta" first

#### Scenario: Empty library
- **WHEN** the library has no prompts
- **THEN** the page says "No saved prompts yet" and suggests examples such as "Analyze a Jira ticket"

### Requirement: Rules shared by both prompt lists
The saved prompt library and every repository's prompt list (`repo-prompts`) SHALL follow the same rules, stated here once: a
prompt's id SHALL be the slug of its name, with `-2`, `-3`… on a clash, and SHALL never change, so renaming keeps it and tasks
and replies that bound or ticked it keep sending it; saving a prompt with files SHALL replace its files with the ones sent; an
unknown prompt id SHALL answer 404 on edit and delete.

#### Scenario: Readable id
- **WHEN** you add a prompt named "Analyze Jira ticket"
- **THEN** it is stored with id `analyze-jira-ticket`

#### Scenario: Rename keeps the id
- **WHEN** you rename `plan-first` to "Plan, then wait"
- **THEN** its id stays `plan-first` and queued tasks that bound it still send it

### Requirement: Prompt names and sizes
In both prompt lists a blank name SHALL be refused with 400 "Give the prompt a name.", a name already used in the same list
(ignoring case) SHALL be refused with 409 "A prompt named "<name>" already exists.", both when adding and when renaming, and a
name SHALL be at most 120 characters and a body at most 200,000 characters (400 otherwise).

#### Scenario: Duplicate refused
- **WHEN** you add "plan first" while "Plan first" exists in the same list
- **THEN** the request is refused with 409 "A prompt named "plan first" already exists."

#### Scenario: Rename to a taken name
- **WHEN** you rename "Style" to "plan FIRST" while "Plan first" exists in the same list
- **THEN** the request is refused with 409 and "Style" keeps its name

#### Scenario: Name too long
- **WHEN** a prompt is added with a 121-character name
- **THEN** the request is refused with 400

### Requirement: Adding a saved prompt
The system SHALL let you add a saved prompt from the Prompts page's Add prompt button (a dialog with name, body, files and a
full-window body editor; Cmd/Ctrl+Enter adds), following the rules shared by both prompt lists. The new prompt SHALL open
expanded.

#### Scenario: Added from the page
- **WHEN** you add "Plan first" from the Add prompt dialog
- **THEN** it is added at the end of the library and opens expanded on the page

### Requirement: Editing a saved prompt
The system SHALL let you expand a saved prompt to edit its name, body and files, saved with Save or Cmd/Ctrl+S, showing an
"unsaved" badge while edits are not saved and the prompt's id, following the rules shared by both prompt lists.

#### Scenario: Unsaved badge
- **WHEN** you change a saved prompt's body without saving
- **THEN** it shows "unsaved" until you save

### Requirement: Deleting a saved prompt
The system SHALL delete a saved prompt only after a confirmation saying tasks already queued with it won't send it and their
history says so.

#### Scenario: Confirmed delete
- **WHEN** you delete "Plan first" and confirm "Delete prompt"
- **THEN** it leaves the library

### Requirement: Binding saved prompts to a message
The system SHALL let you tick saved prompts in the "Saved prompts" section of the Prompts picker in the composer and in a task's
reply box, show each ticked prompt as a removable chip, and store the ticked ids on the task or reply in library order whatever
order they were ticked in. An id not in the library is refused (see `prompt-assembly` › Default repo prompts when none are given).

#### Scenario: Ticked in reverse
- **WHEN** you tick "Plan first" and then "Analyze Jira ticket" and queue the task
- **THEN** the task stores `analyze-jira-ticket`, `plan-first`

#### Scenario: Reply binds a prompt
- **WHEN** you reply to a task with "and commit it" and tick "Commit style"
- **THEN** the reply stores `commit-style` and its run sends that prompt's text with the reply

#### Scenario: Unknown id refused
- **WHEN** a task is queued with saved prompt id `nope`
- **THEN** the request is refused and nothing is queued

### Requirement: A prompt-only task is titled after its prompts
The system SHALL title a task queued with an empty message and only bound saved prompts after the bound prompts' names (what
counts as empty is `prompt-assembly` › Empty message refused).

#### Scenario: Prompt-only task
- **WHEN** you queue a task with no message and "Review the branch" bound
- **THEN** the task is titled "Review the branch" and sends that prompt with no message

### Requirement: Deleted prompts drop out of the picker
The system SHALL refetch the library each time a Prompts picker opens and untick any bound prompt no longer in it.

#### Scenario: Deleted on the Prompts page
- **WHEN** a ticked saved prompt is deleted and you open the picker again
- **THEN** it is no longer listed or ticked

### Requirement: Saved prompts carry screenshots
The system SHALL let you attach files (pick, paste or drop) to a saved prompt, and send them with the prompt whenever it is bound,
before the message's own files (the listing itself belongs to `prompt-assembly`). A file a saved prompt or repo prompt still uses
SHALL NOT be deleted when a task that also used it leaves the queue or by the startup sweep.

#### Scenario: Screenshot sent with the prompt
- **WHEN** a task binds "Design" which has a saved screenshot
- **THEN** the run's attached files include that screenshot before the message's files

#### Scenario: Shared file kept
- **WHEN** a finished task attached a file that the "Design" prompt also uses
- **THEN** that file is kept after the task leaves the queue

### Requirement: Screenshot not on this computer
The system SHALL report, for each saved prompt and repo prompt, which of its files are not on this computer (synced from
another computer; files never sync), and the prompt editor SHALL show "Screenshot not on this computer" (or "N screenshots not on
this computer") with "added on another one; files don't sync" instead of a broken preview.

#### Scenario: Synced prompt without its file
- **WHEN** a prompt synced from another computer refers to a screenshot whose file is missing here
- **THEN** opening the prompt shows "Screenshot not on this computer (added on another one; files don't sync)."
