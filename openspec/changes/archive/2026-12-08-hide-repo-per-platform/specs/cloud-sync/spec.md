## MODIFIED Requirements

### Requirement: Repos and prompts that sync
The system SHALL sync each repo's name, SSH host, path(s), base branch, account chain, committer, labels, hidden flag, the platforms it is hidden on and GitHub issue settings (mode, label, template, close on finish), the Prompts library (text and screenshot references) and each repo's prompts. A pulled repo that does not say which platforms it is hidden on (sent by an older build) SHALL keep the local ones.

#### Scenario: Prompt library edit
- **WHEN** the user edits a saved prompt on the Mac while both machines are signed in
- **THEN** the PC's Prompts page shows the edit after the next sync

#### Scenario: Hidden on Windows from the Mac
- **WHEN** the Mac hides repo `app` on `windows` while both machines are signed in
- **THEN** after the next sync the PC leaves `app` out and the Mac still shows it
