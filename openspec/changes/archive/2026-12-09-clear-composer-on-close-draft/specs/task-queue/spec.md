## MODIFIED Requirements

### Requirement: Drafts
The system SHALL save the composer's task as a draft with "Mark as draft": a draft sits in the queue, SHALL NOT run, is not logged in activity, and needs no account chain. Clicking a draft in the queue SHALL load its message, repos, account, model, effort, mode, prompts and files back into the composer ("Editing draft …", with a button to close the draft).

#### Scenario: A draft never runs
- **WHEN** you mark a task as draft
- **THEN** it shows in the queue with a dashed border and status draft
- **AND** no CLI is started for it and its activity log is empty

#### Scenario: Opening a draft
- **WHEN** you click a draft in the queue
- **THEN** the composer holds its message and picks and shows "Editing draft <title>"

## ADDED Requirements

### Requirement: Closing the loaded draft empties the composer
Closing the loaded draft SHALL keep the saved draft unchanged and SHALL empty the composer: the message, files and bound saved prompts are cleared (unsaved edits are dropped), each repo's default prompts are ticked again and the mode returns to Auto. The repo, account, model and effort picks SHALL stay.

#### Scenario: Closing the loaded draft
- **GIVEN** a draft with a message, a file and a saved prompt is loaded and you have edited the message
- **WHEN** you press the close button on "Editing draft <title>"
- **THEN** the message box is empty, no file or saved prompt is attached and the mode is Auto
- **AND** the draft is still in the queue with the content it was saved with

#### Scenario: Opening the draft again after closing it
- **GIVEN** you edited a loaded draft's message and closed it without saving
- **WHEN** you click the draft in the queue again
- **THEN** the composer holds the saved message, not the dropped edit
