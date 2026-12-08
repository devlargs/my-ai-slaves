## MODIFIED Requirements

### Requirement: Remote accounts use the server's own login
The system SHALL let a subscription be created on an SSH host for Claude Code, Cursor or Gemini (Antigravity), using the server's own CLI login and commands (`claude`, `cursor-agent` or `agy`) with no config folder on this computer, SHALL allow only one per CLI per host, and SHALL refuse a second with "<host> already has a <CLI> account. It uses the server's own login, so one is enough."

#### Scenario: Second Claude account on the same host
- **GIVEN** host `dev` already has a Claude Code subscription
- **WHEN** the user adds another Claude Code subscription on `dev`
- **THEN** it is refused with the "already has a Claude Code account" message

#### Scenario: Remote account created
- **WHEN** the user adds a Claude Code subscription on `dev`
- **THEN** it is tied to `dev`, runs `dev`'s own `claude`, and has no login folder on this computer
