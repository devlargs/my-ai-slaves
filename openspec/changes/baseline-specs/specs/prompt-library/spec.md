# Spec Delta

## Purpose

The saved prompt library holds reusable named prompts, managed on the Prompts page, that you bind to any task message or
reply so their text and screenshots are sent with it.

## ADDED Requirements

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

### Requirement: Adding a saved prompt
The system SHALL let you add a saved prompt from the page's Add prompt button (a dialog with name, body, files and a full-window
body editor; Cmd/Ctrl+Enter adds). The id SHALL be the slug of the name (with `-2`, `-3`… on a clash). A blank name, or a name
already in the library ignoring case, SHALL be refused. The new prompt SHALL open expanded.

#### Scenario: Readable id
- **WHEN** you add a prompt named "Analyze Jira ticket"
- **THEN** it is stored with id `analyze-jira-ticket`

#### Scenario: Duplicate refused
- **WHEN** you add "plan first" while "Plan first" exists
- **THEN** the request is refused with "A prompt named "plan first" already exists."

### Requirement: Editing a saved prompt
The system SHALL let you expand a saved prompt to edit its name, body and files, saved with Save or Cmd/Ctrl+S, showing an
"unsaved" badge while edits are not saved and the prompt's id. Renaming SHALL keep the id, so tasks and replies that bound it
keep sending it. Saving files SHALL replace the prompt's files.

#### Scenario: Rename keeps the id
- **WHEN** you rename `plan-first` to "Plan, then wait"
- **THEN** its id stays `plan-first` and queued tasks that bound it still send it

### Requirement: Deleting a saved prompt
The system SHALL delete a saved prompt only after a confirmation saying tasks already queued with it won't send it and their
history says so.

#### Scenario: Confirmed delete
- **WHEN** you delete "Plan first" and confirm "Delete prompt"
- **THEN** it leaves the library

### Requirement: Binding saved prompts to a message
The system SHALL let you tick saved prompts in the "Saved prompts" section of the Prompts picker in the composer and in a task's
reply box, show each ticked prompt as a removable chip, and store the ticked ids on the task or reply in library order whatever
order they were ticked in. An id not in the library SHALL be refused with "Unknown saved prompt(s)".

#### Scenario: Ticked in reverse
- **WHEN** you tick "Plan first" and then "Analyze Jira ticket" and queue the task
- **THEN** the task stores `analyze-jira-ticket`, `plan-first`

#### Scenario: Reply binds a prompt
- **WHEN** you reply to a task with "and commit it" and tick "Commit style"
- **THEN** the reply stores `commit-style` and its run sends that prompt's text with the reply

#### Scenario: Unknown id refused
- **WHEN** a task is queued with saved prompt id `nope`
- **THEN** the request is refused and nothing is queued

### Requirement: A bound prompt can be the whole message
The system SHALL queue a task with an empty message when a bound saved prompt has text or files, titling it after the bound
prompts' names. A task whose only content is a blank bound prompt SHALL be refused as empty.

#### Scenario: Prompt-only task
- **WHEN** you queue a task with no message and "Review the branch" bound
- **THEN** the task is titled "Review the branch" and sends that prompt with no message

#### Scenario: Blank prompt only
- **WHEN** you queue a task with no message, no file and only a prompt whose body is blank
- **THEN** it is refused with "The task message is empty" and nothing is queued

### Requirement: Latest text sent at run time
The system SHALL send a bound prompt's current text and files when the run starts, not the text it had when queued. A bound prompt
deleted before the run SHALL be skipped and logged as a warning ("Saved prompt(s) no longer in the library, not sent"). A task
left with nothing to send because its only bound prompt was deleted SHALL fail with "The task message is empty" instead of
retrying.

#### Scenario: Edited while queued
- **WHEN** a queued task bound "Style" and its body changes from "OLD STYLE" to "NEW STYLE" before it runs
- **THEN** the run sends "NEW STYLE"

#### Scenario: Only bound prompt deleted
- **WHEN** a task with no message bound only "Only" and "Only" is deleted before it runs
- **THEN** the task fails with "The task message is empty" and leaves the queue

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
The system SHALL report, for each saved prompt and repo prompt, the ids of its files that are not on this computer (synced from
another computer; files never sync), and the prompt editor SHALL show "Screenshot not on this computer" (or "N screenshots not on
this computer") with "added on another one; files don't sync" instead of a broken preview.

#### Scenario: Synced prompt without its file
- **WHEN** a prompt synced from another computer refers to a screenshot whose file is missing here
- **THEN** opening the prompt shows "Screenshot not on this computer (added on another one; files don't sync)."
