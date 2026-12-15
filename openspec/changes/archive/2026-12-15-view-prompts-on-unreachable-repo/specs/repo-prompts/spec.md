## ADDED Requirements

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
