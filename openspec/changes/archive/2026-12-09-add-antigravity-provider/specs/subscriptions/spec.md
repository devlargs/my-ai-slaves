## ADDED Requirements

### Requirement: One local Antigravity account per computer
The system SHALL refuse a second local Gemini (Antigravity) account, because the Antigravity CLI keeps its Google login in the system keyring under a fixed name. The Provider picker SHALL disable Gemini when this computer already has one, and the add form SHALL explain why.

#### Scenario: Second Gemini account refused
- **WHEN** a local Gemini account exists and you add another local Gemini account through the API
- **THEN** the request is refused with "Only one Gemini account is supported on this Mac…"

### Requirement: Usage limit detection for Antigravity
The system SHALL treat an Antigravity run that produced no agent output and did not succeed as limited when a line of its result error or standard error matches a limit pattern, case-insensitive: Antigravity's `limitPatterns` in `settings.json` when not empty, else built-in ones (quota, resource exhausted, rate limit, usage limit, limit reached, out of credits, 429). An invalid pattern SHALL be ignored.

#### Scenario: Quota exhausted
- **WHEN** a Gemini run ends with status ERROR and the error "Quota exceeded for this model", having produced no output
- **THEN** the account is limited and the task falls back to the next account

#### Scenario: Agent's own words aren't a limit
- **WHEN** a Gemini run that wrote text ends with an error mentioning "429"
- **THEN** it is a failure, not a limit

### Requirement: Antigravity limit reset time
A limited Gemini account's reset time SHALL be the earliest reset of a fully used window in the quota the CLI reports after the run (see `usage-stats` › Gemini quota bars), else as `Limited until its reset time` says.

#### Scenario: Five-hour window used up
- **WHEN** a Gemini run hits its limit and the quota then shows the five-hour window 0% left, resetting at 3:00pm
- **THEN** the account is limited until 3:00pm

### Requirement: Deleting a Gemini account keeps the CLI signed in
The Antigravity CLI has no logout command, so deleting a local Gemini account SHALL run no logout, SHALL delete its config folder and leave the CLI signed in, and the confirmation SHALL say so and how to sign out (`/logout` in `agy`).

#### Scenario: Local Gemini delete
- **WHEN** you delete the local Gemini account
- **THEN** no logout command runs, its folder is removed and it leaves every repo's chain

## MODIFIED Requirements

### Requirement: Adding a subscription account
The system SHALL let you add an account on Settings → "Subscription accounts" with a label, a provider (Claude Code, Cursor
Agent or Gemini (Antigravity)) and where it runs ("this Mac/PC", or an SSH host as in `remote-repos`). The label SHALL be lowercase letters,
digits, `_` or `-` (max 64, starting with a letter or digit) and SHALL be the account's id. A taken label SHALL be refused
with "The name "<label>" is already taken. Pick another one."

#### Scenario: Local account opens the login
- **WHEN** you add `work_1-claude` as Claude Code on this Mac with "Add & log in"
- **THEN** the account is created with status unknown, its login status is checked at once, and the login dialog opens

#### Scenario: Invalid label
- **WHEN** you type `Work 1`
- **THEN** the label is lowercased as you type and the Add button stays disabled while it doesn't match the label rule

### Requirement: Logged-out runs
The system SHALL treat a run as logged out on a Claude assistant error `authentication_failed` or API status 401, or, only when the
agent produced no output, on a CLI line like "Not logged in" / "Please run /login" / "OAuth token has expired" (Cursor and
Antigravity: "not logged in", "authentication required", "unauthorized", "401"). It SHALL mark the account logged out, log "Log in again on the Settings page", and fall back.

#### Scenario: Cursor not logged in
- **WHEN** a Cursor run's stderr says "Not logged in"
- **THEN** the account shows logged out and the task moves to the next account

#### Scenario: Gemini not signed in
- **WHEN** a Gemini run ends with an "authentication required" error and no output
- **THEN** the account shows logged out and the task moves to the next account

### Requirement: What deleting does to the login
Deleting a local account SHALL run its CLI's logout when it has one (given 20 seconds) and delete its config folder; the confirmation SHALL warn
that deleting a local Cursor account logs the Cursor CLI out on the whole computer. A remote account SHALL be removed without
touching the server's login (`remote-repos` › "Deleting a remote account never logs the server out").

#### Scenario: Local delete
- **WHEN** you delete the local account `work_1-claude`
- **THEN** `claude auth logout` runs with its config folder, the folder is removed and it leaves every repo's chain
