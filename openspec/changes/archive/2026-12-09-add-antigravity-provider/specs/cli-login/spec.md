## ADDED Requirements

### Requirement: Antigravity login
The Antigravity CLI has no login command, so the system SHALL log a Gemini account in by starting `agy` in the hidden terminal and choosing "Google OAuth" when its sign-in menu shows it. The sign-in link SHALL be shown as for the other CLIs, and a pasted code SHALL be typed into the CLI as for Claude. Credentials stay in the CLI's keyring entry.

#### Scenario: Menu answered
- **WHEN** you click Log in on the local Gemini account and `agy` shows its sign-in menu
- **THEN** "Google OAuth" is chosen and the dialog shows the sign-in link once the CLI prints it

### Requirement: Antigravity login finishes by status check
Because `agy` keeps running after signing in, the system SHALL check a Gemini login's status every three seconds while it is open and SHALL finish it as success, stopping the CLI, once the check says logged in.

#### Scenario: Gemini sign-in
- **WHEN** you sign in on the page the CLI opened
- **THEN** the dialog shows "Logged in." within a few seconds, without the CLI exiting

#### Scenario: Already signed in
- **WHEN** you click Log in on a Gemini account whose CLI is already signed in on this computer
- **THEN** the login finishes as success at the first status check

### Requirement: Antigravity status check
A Gemini account's status check SHALL run `agy usage --json`: success is logged in; output saying "authentication required", "not logged in" or "unauthorized" is logged out; anything else is unknown.

#### Scenario: Signed out
- **WHEN** `agy usage --json` fails with "authentication required"
- **THEN** the account shows logged out
