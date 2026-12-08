# subscriptions Specification

## Purpose

Subscriptions are the Claude Code and Cursor Agent accounts tasks run on. Each repository orders them in a fallback chain,
and a run that hits a usage limit or a lost login moves on to the next account.

## Requirements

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

### Requirement: Each local account has its own CLI config folder
The system SHALL give every local account its own folder `cli-config/<label>` inside the data folder (stored relative to it, so
moving the data folder keeps it working; older project-relative and absolute entries still resolve) and run its CLI with
`CLAUDE_CONFIG_DIR` (Claude Code) or `CURSOR_CONFIG_DIR` (Cursor) pointing there, so Claude logins never collide. The folder
SHALL be created whenever a command for the account runs, if missing.

#### Scenario: Two Claude accounts
- **WHEN** `work_1-claude` and `work_2-claude` both run tasks
- **THEN** each run gets `CLAUDE_CONFIG_DIR` set to its own `cli-config/<label>` folder

#### Scenario: Folder missing on this computer
- **WHEN** a local account's config folder does not exist here (a synced account or another platform's data folder)
- **THEN** it is created before the CLI command starts

### Requirement: One local Cursor account per computer
The system SHALL refuse a second local Cursor account, because the Cursor CLI keeps its login in one place (the macOS Keychain)
under a fixed name, shared by every config folder. The Provider picker SHALL disable Cursor Agent when this computer already has
one, and the add form SHALL explain why.

#### Scenario: Second Cursor account refused
- **WHEN** a local Cursor account exists and you add another local Cursor account through the API
- **THEN** the request is refused with "Only one Cursor account is supported on this Mac…"

### Requirement: Account list order
The system SHALL let you drag accounts into a new order on Settings; that order SHALL pre-fill the chain of a newly added
repository (its machine's accounts, in this order). If saving the order fails, the list SHALL go back to the previous order.

#### Scenario: New repo chain
- **WHEN** the accounts are ordered `a`, `b`, `c` (all local) and you add a local repository
- **THEN** its chain is `a`, `b`, `c`

### Requirement: Creating accounts for a remote repo
For a repo on an SSH host, the chain editor on the Repos page SHALL offer "Claude Code on <host>" / "Cursor on <host>" buttons
for a CLI that host has no account for yet; a click SHALL create that host's account (labelled `<host>-claude` or
`<host>-cursor`, with `-2`, `-3`… when taken) and add it to the repo's chain.

#### Scenario: Repo on a host with no accounts
- **WHEN** a repo on host `devbox` has no accounts on `devbox`
- **THEN** its chain editor offers "Claude Code on devbox" and "Cursor on devbox"

#### Scenario: Add a host account from the repo
- **WHEN** you click "Claude Code on devbox"
- **THEN** an account `devbox-claude` is created on `devbox` and added to the repo's chain

### Requirement: Account chain per repository
The system SHALL let you edit each repository's account chain on the Repos page: add an account on the repo's machine
(`remote-repos` › "Accounts serve only repos on the same machine"), drag to reorder, remove. An unknown or hidden account id
SHALL be refused with "Unknown accounts: …"; a chain account that no longer exists SHALL show "missing". An empty chain SHALL
say tasks can't run until you add one, and queueing a task with no picked account on it SHALL be refused.

#### Scenario: Empty chain
- **WHEN** you queue a task on a repo whose chain is empty and no account is picked
- **THEN** it is refused with ""<repo>" has no accounts in its chain. Add some on the Repos page."

### Requirement: First usable account runs the task
The system SHALL try a task's candidates in order (the task's picked account first, then the repository's chain, each account once)
and run on the first that is on the repo's machine (see `remote-repos`), not logged out, not limited and not being deleted. An account whose status is unknown SHALL be
usable. When none is usable the task SHALL wait with a note naming each skipped account and why, and look again when the earliest
limit ends.

#### Scenario: Falls through
- **WHEN** the chain is `a` (limited), `b` (logged out), `c` (available)
- **THEN** the task runs on `c`

#### Scenario: All limited
- **WHEN** every chain account is limited
- **THEN** the task stays pending with "No account available: a (limited), b (limited)." and "Next one frees up at <time>"

### Requirement: Picking an account for one task
The system SHALL let the composer's account picker choose "Repo's account chain" (the default) or one account (listed with its
status). A picked account SHALL be stored on the task and tried before the repository's chain on every run of it. Deleting an
account SHALL clear it from every task that picked it.

#### Scenario: Picked account first
- **WHEN** a task picks `c` on a repo whose chain is `a`, `b`
- **THEN** it runs on `c` if usable, else on `a`, then `b`

### Requirement: Usage limit detection for Claude Code
The system SHALL treat a Claude Code run as limited when its stream reports the rate limit as rejected, an assistant
rate-limit error, a result with API status 429, or (only when the agent produced no output) a line starting "You've hit your … limit",
"You've reached your usage limit" or "Claude AI usage limit reached". A 529 overloaded error SHALL NOT count. Claude SHALL run
with `autoContinueAtUsageLimit: false` so it ends instead of waiting out a limit.

#### Scenario: Agent's own words aren't a limit
- **WHEN** a run that produced output ends with text "Fixed the usage limit banner, but tests fail"
- **THEN** it is not treated as a usage limit

#### Scenario: Overloaded
- **WHEN** a run fails with API status 529
- **THEN** no account is marked limited

### Requirement: Usage limit detection for Cursor Agent
The system SHALL treat a Cursor run that produced no agent output as limited when a line of its output matches one of the limit
patterns, case-insensitive. The patterns SHALL be the Cursor limit patterns in `settings.json` (`limitPatterns`, no field on the page) when not empty, otherwise built-in ones
(usage limit, rate limit, quota, limit reached, hit your/the … limit, out of usage/credits/requests, 429); an invalid pattern SHALL
be ignored.

#### Scenario: Custom patterns replace defaults
- **WHEN** `limitPatterns` is `["plan exhausted"]`
- **THEN** stderr "plan exhausted" is a limit and "usage limit" is not

### Requirement: Limited until its reset time
The system SHALL mark a limited account limited with the reason, until a reset time: the stream's reset time, else one
parsed from the limit text ("resets 3:45pm", "resets Mon 12:00am": today, tomorrow or the next such weekday). With none, or
one already past, it SHALL be limited for Settings' limit cooldown (minutes, default 60). A limit whose time has passed SHALL
read as available and be saved as available on the scheduler's next pass.

#### Scenario: Reset from text
- **WHEN** at 2:00pm a run fails with "You've hit your session limit · resets 3:45pm"
- **THEN** the account is limited until 3:45pm today

#### Scenario: No reset time
- **WHEN** a Claude run gets a 429 with no reset time and the cooldown is 60 minutes
- **THEN** the account is limited for 60 minutes

#### Scenario: Reset time already past
- **WHEN** the stream's reset time is a minute ago
- **THEN** the account is limited for the cooldown, not marked available at once

### Requirement: Fall back to the next account
The system SHALL, when a run ends on a usage limit or a logged-out account, put the task back to pending and run it on the next
usable account. A first run SHALL start a new session there, leaving the repository as it is; a reply SHALL keep its session and
wait for an account of the same CLI. The activity log SHALL record "<a> hit usage limit, retrying on <b>" (or "…; no other account
available, waiting.").

#### Scenario: Limit on Claude, Cursor next
- **WHEN** `work_1-claude` hits a limit and `work_2-cursor` is next in the chain
- **THEN** the task runs on `work_2-cursor` with the same full prompt, and nothing in the repo is reset

### Requirement: Fallbacks are capped
The system SHALL count consecutive runs that end on a limit or a logged-out account and fail the task once the count reaches two per
candidate account, logging "Stopped after N runs that ended on a usage limit (last: <account>, <reason>)" ("…ended on a logged-out account" when
they ended logged out). A finished, stopped or
failed run SHALL reset the count.

#### Scenario: Single account limited twice
- **WHEN** a task's only account hits a limit, the limit is cleared, and it hits the limit again
- **THEN** the task fails with "Stopped after 2 runs that ended on a usage limit"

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

### Requirement: Account status on Settings
The system SHALL show each account's provider, host badge, status (available, limited with a countdown, logged out, unknown), the
email and plan from the last status check (only while it isn't logged out), the last limit reason, and the actions Log in / Log in again, Check, and Clear limit
(only while limited). Clear limit SHALL make the account available at once.

#### Scenario: Clear limit
- **WHEN** you click Clear limit on a limited account
- **THEN** it shows available and waiting tasks may start on it

### Requirement: Deleting an account
The system SHALL delete an account only after confirmation, refusing while a task runs on it or while it is already being
deleted (409 "Account "<id>" is already being deleted."); no run SHALL start on it meanwhile. A deleted account SHALL leave every
chain, every task's picked account and `usage-limits.json`. This is the only time the app logs an account out.

#### Scenario: Deleted twice at once
- **WHEN** a second delete of the same account arrives while the first is running
- **THEN** it is refused with 409

#### Scenario: Busy account
- **WHEN** you delete an account a task is running on
- **THEN** it is refused with "Task "<id>" is running on account "<id>"…"

### Requirement: What deleting does to the login
Deleting a local account SHALL run its CLI's logout when it has one (given 20 seconds) and delete its config folder; the confirmation SHALL warn
that deleting a local Cursor account logs the Cursor CLI out on the whole computer. A remote account SHALL be removed without
touching the server's login (`remote-repos` › "Deleting a remote account never logs the server out").

#### Scenario: Local delete
- **WHEN** you delete the local account `work_1-claude`
- **THEN** `claude auth logout` runs with its config folder, the folder is removed and it leaves every repo's chain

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

### Requirement: Settings lists only accounts a usable repo uses
The Subscription accounts list on Settings SHALL show only accounts in the account chain of at least one usable repo: one
that is not unreachable, whose folder is found on this computer and whose path is set here. With no repos every account
SHALL be shown.

#### Scenario: Repo unreachable
- **WHEN** `dev-claude` is only in the chain of a repo on an SSH host that is unreachable
- **THEN** Settings doesn't list `dev-claude`

#### Scenario: Path not set here
- **WHEN** `tinsel-claude` is only in the chain of a repo whose path isn't set on this computer
- **THEN** Settings doesn't list `tinsel-claude`

### Requirement: Unused accounts are folded, not lost
The accounts left out SHALL be folded behind a "Show N not used by any repo" button under the list, which shows them with
their actions ("Hide unused" folds them again). An account added on the page SHALL stay shown. Reordering the shown accounts
SHALL keep the folded ones in their places.

#### Scenario: Show unused
- **WHEN** one account is folded and you click "Show 1 not used by any repo"
- **THEN** it is listed with its actions, and "Hide unused" folds it again

#### Scenario: Drag keeps folded accounts in place
- **WHEN** the accounts are `a`, `x` (unused), `b` and you drag `b` above `a`
- **THEN** the saved order is `b`, `x`, `a`
