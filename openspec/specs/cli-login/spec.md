# cli-login Specification

## Purpose

Log a subscription account's CLI in from inside the app, the way the CLI does it on its own, without a terminal, and keep each
account's login status up to date.

## Requirements

### Requirement: Login runs the CLI's own command in a hidden terminal
The system SHALL log an account in by running the CLI's own login command in a hidden pseudo-terminal: `claude auth login` for
Claude Code and `agent login` (or the account's configured command) for Cursor, with the account's config folder as
`CLAUDE_CONFIG_DIR` / `CURSOR_CONFIG_DIR` and working folder. No terminal window SHALL be shown, and the credentials SHALL end up
only in the account's own config folder (or Cursor's Keychain entry), never in the app's files.

#### Scenario: Claude login
- **WHEN** you click Log in on local account `work_1-claude`
- **THEN** `claude auth login` starts in a hidden terminal with `CLAUDE_CONFIG_DIR` set to that account's folder

#### Scenario: Config folder missing
- **WHEN** the account's config folder doesn't exist on this computer (a data folder from another computer)
- **THEN** it is created and the login starts

### Requirement: Remote accounts log in on the server
The system SHALL run a remote account's login command on its SSH host through `ssh -tt`, so the CLI still sees a terminal.

#### Scenario: Remote login
- **WHEN** you click Log in on an account on host `box`
- **THEN** the login command runs on `box` over `ssh -tt`

### Requirement: Login dialog follows the sign-in
The system SHALL open a "Log in: <account>" dialog that says you sign in on the provider's own website and the app never sees
your password. It SHALL show "Opening the sign-in page in your browser…", then, once the CLI prints a sign-in link, "Sign in on the
page that opened in your browser. This finishes by itself." with "Open sign-in page" and "Copy link" buttons, then "Checking the
login…", then "Logged in as <email>." (or "Logged in.") with Done.

#### Scenario: Browser sign-in completes
- **WHEN** you sign in on the page the CLI opened and the CLI exits
- **THEN** the dialog shows "Checking the login…" and then "Logged in as <email>."
- **AND** the account's status becomes available

### Requirement: Sign-in link is never cut off
The system SHALL take the sign-in link only from complete output lines (or from the whole output once the command has exited),
with terminal colours, hyperlink escapes and carriage returns stripped, and run the terminal 500 columns wide so long links are not
wrapped.

#### Scenario: Link split across chunks
- **WHEN** the CLI's output arrives with the link cut in the middle of a chunk
- **THEN** no link is shown until the line is complete, and then the full link is shown

### Requirement: Pasting a code for Claude
The system SHALL, for Claude Code logins only, offer "The page showed a code instead? Paste it here" while waiting for sign-in. A
pasted code SHALL be typed into the CLI ("Checking the code…") and the login status checked every two seconds for up to a minute.
When the CLI prints an error and asks again, the dialog SHALL show "That code didn't work." with the CLI's words. A blank code, or
one sent when none is awaited, SHALL be refused.

#### Scenario: Wrong code
- **WHEN** you paste a wrong code and the CLI answers with an error and its code prompt again
- **THEN** the dialog shows "That code didn't work. <CLI message>" and the code box stays open

#### Scenario: Code pasted before the prompt
- **WHEN** you paste a code before the CLI's first code prompt has appeared
- **THEN** the prompt appearing afterwards is not reported as a rejection

### Requirement: Login result is verified by a status check
The system SHALL decide a login's outcome with the account's status check, not the command's exit code: when the command
exits, a logged-in status SHALL finish it as success, otherwise it SHALL fail with the last lines of the CLI's output (or "The
login command exited with code N."). A successful login SHALL wake the queue.

#### Scenario: Login command fails
- **WHEN** the login command exits and the status check says logged out
- **THEN** the dialog shows the CLI's last lines as the failure with a Try again button

### Requirement: Remote Cursor login result
A Cursor account on an SSH host, whose status is never checked (`remote-repos` › "Cursor login is never status-checked on a
server"), SHALL have its login succeed when the login command exits with code 0, and fail otherwise as above.

#### Scenario: Remote Cursor login
- **WHEN** the login command for a Cursor account on host `box` exits with code 0
- **THEN** the login finishes as success without running a status command on `box`

### Requirement: One login per account at a time
The system SHALL cancel a running login for the same account when a new one starts ("Replaced by a new login."), stop a login after
15 minutes ("Timed out. Start the login again."), stop every login when the server stops, and forget a finished login after 10 minutes.

#### Scenario: Login started twice
- **WHEN** you start a login for an account that already has one in progress
- **THEN** the earlier one is cancelled and its terminal closed

### Requirement: Cancel and close
The system SHALL stop the login and close its terminal when you click Cancel or close the dialog before it finishes. Clicking outside
the dialog SHALL NOT close it. A failed or cancelled login SHALL offer Try again.

#### Scenario: Cancel
- **WHEN** you click Cancel while waiting for sign-in
- **THEN** the login is cancelled and its hidden terminal is killed

### Requirement: Login that can't start says why
The system SHALL show in the dialog why a login couldn't start, e.g. "Could not start the login (<command>): <error>" when the CLI
isn't installed, and SHALL refuse to start a login for an account blocked on this computer, showing its blocked reason (see
`cloud-sync`).

#### Scenario: CLI not installed
- **WHEN** the configured `claude` command doesn't exist
- **THEN** the dialog shows "Could not start the login (claude): …" instead of waiting

### Requirement: Show details
The system SHALL offer "Show details" in the dialog, showing the last part of the CLI's plain-text output ("No output yet." before
any).

#### Scenario: Details
- **WHEN** you click Show details during a login
- **THEN** the CLI's recent output is shown as plain text

### Requirement: Login status checks
The system SHALL check an account's login with `claude auth status --json` (email, subscription type as plan) or `agent
status --format json` (email, team as "Team: <name>"; older text output read for "not logged in" / "logged in"): on startup
for every account, when one is added, on Check and after a login (never for a Cursor account on an SSH host). Unreadable
output SHALL leave the status unknown. Email and plan SHALL stay in memory only.

#### Scenario: Check button
- **WHEN** you click Check on an account whose CLI reports it logged in as `me@example.com`, plan `max`
- **THEN** the account shows available with "me@example.com · max"

#### Scenario: Startup
- **WHEN** the app starts
- **THEN** every account's login status is checked and the queue looks for runnable tasks

#### Scenario: Unreadable status output
- **WHEN** the status command of a limited account prints something the app can't read
- **THEN** the account stays limited, and no email or plan is written to the data folder

### Requirement: Stale Claude lock folders cleared
The system SHALL, before each local Claude run and each local Claude status check, move that account's Claude lock folders
(`.oauth_refresh.lock`, `.storage-write.lock` inside its config folder and `<account>.lock` beside it) that are older than one
minute into `cli-config/.stale-locks/`, deleting in place when a move fails, then delete what it can there. It SHALL do nothing
while another run of the account is going on, never touch fresher locks or any other file, and never read inside them.

#### Scenario: Old lock moved
- **WHEN** a local Claude account's `.oauth_refresh.lock` is an hour old and `<account>.lock` was just made
- **THEN** before the run the old one is gone and the fresh one stays

### Requirement: A refused login retries once
The system SHALL, when a local Claude run is refused as logged out and either a stuck lock was cleared or `claude auth status` says
it is logged in, put the task back and retry once on the same account, logging "<account>'s run was refused as logged out; …
Trying once more." If it is refused again while the status check says logged in, the account SHALL be marked logged out with a
warning that logging in again may not help.

#### Scenario: Stuck lock caused the 401
- **WHEN** a run gets a 401 and a stuck `.oauth_refresh.lock` is cleared
- **THEN** the task runs once more on the same account and the account stays available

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
