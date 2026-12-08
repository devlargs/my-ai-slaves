## ADDED Requirements

### Requirement: Antigravity cannot make worktrees
Before each run on a local Gemini account, the system SHALL make the Antigravity CLI's settings file (`~/.gemini/antigravity-cli/settings.json`) deny `command(git worktree)` in `permissions.deny` (deny rules hold in every mode), keeping every other key and rule. A file that exists but isn't valid JSON SHALL be left as it is. A remote Gemini account's server settings SHALL be left as they are.

#### Scenario: Settings file with other rules
- **WHEN** a local Gemini account is prepared and its settings file denies `command(sudo)`
- **THEN** the file denies both `command(sudo)` and `command(git worktree)` and its other keys are kept

#### Scenario: No settings file yet
- **WHEN** the settings file doesn't exist
- **THEN** it is created with only the deny rule
