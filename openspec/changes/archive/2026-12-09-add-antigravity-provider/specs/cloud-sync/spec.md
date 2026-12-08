## ADDED Requirements

### Requirement: Second Antigravity subscription kept blocked
When a pulled local Gemini (Antigravity) subscription arrives on a machine that already has a local Gemini subscription, the system SHALL keep it blocked exactly as `Second Cursor subscription kept blocked` keeps a second Cursor subscription, with the reason that only one Gemini account can log in on this computer.

#### Scenario: Two Gemini accounts
- **WHEN** the PC has `pc-gemini` and pulls `mac-gemini` (both Gemini, local)
- **THEN** `mac-gemini` is listed logged out with a block reason starting "Only one Gemini account can log in"

### Requirement: Antigravity settings sync
The system SHALL sync Antigravity's model, permission mode, limit patterns and each machine's own command with the other General settings, once they exist; a pulled settings document without them SHALL keep this machine's.

#### Scenario: Gemini model set on the Mac
- **WHEN** the Mac sets Gemini's model while both machines are signed in
- **THEN** the PC runs Gemini with that model after the next sync
