# Spec Delta

## Purpose

Subscriptions are the Claude Code and Cursor Agent accounts tasks run on. Each repository orders them in a fallback chain,
and a run that hits a usage limit or a lost login moves on to the next account.

## ADDED Requirements

### Requirement: Adding a subscription account
The system SHALL let you add an account on Settings → "Subscription accounts" with a label, a provider (Claude Code or Cursor
Agent) and where it runs ("this Mac/PC" or an SSH host from `~/.ssh/config`). The label SHALL be lowercase letters, digits,
`_` or `-` (max 64, starting with a letter or digit) and SHALL be the account's id. A taken label SHALL be refused with
"The name "<label>" is already taken. Pick another one."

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

### Requirement: Remote accounts use the server's own login
The system SHALL create an account with an SSH host without a config folder; its runs SHALL use the login already on that server,
with the server's own `claude` or `cursor-agent` command, not the Settings command path. Only one account per CLI per host SHALL be
allowed ("<host> already has a Claude Code account…"), and adding one SHALL NOT open the login dialog.

#### Scenario: Remote Claude account
- **WHEN** you add `box-claude` as Claude Code on host `box`
- **THEN** it has no config folder, its command is `claude`, and no login dialog opens

#### Scenario: Second account for the same CLI on a host
- **WHEN** `box` already has a Claude Code account and you add another
- **THEN** the request is refused

### Requirement: Remote accounts serve only repos on the same host
The system SHALL only pick, and only let you put in a repository's chain, accounts that run on the same machine as the repository
(this computer for local repos, the same SSH host for remote ones). A chain edit naming an account on another machine SHALL be
refused. A remote repository's chain editor SHALL offer "Claude Code on <host>" / "Cursor on <host>" buttons that create that
host's account and add it to the chain.

#### Scenario: Local account skipped for a remote repo
- **WHEN** a task on a repo on `box` has a local account in its candidates
- **THEN** that account is skipped with "(runs on this Mac, not box)"

#### Scenario: Add a host account from the repo
- **WHEN** a repo on `box` has no Claude Code account on `box` and you click "Claude Code on box"
- **THEN** an account labelled `box-claude` (or `box-claude-2`…) is created on `box` and added to the repo's chain

### Requirement: Account list order
The system SHALL let you drag accounts into a new order on Settings; that order SHALL pre-fill the chain of a newly added
repository (its machine's accounts, in this order). If saving the order fails, the list SHALL go back to the previous order.

#### Scenario: New repo chain
- **WHEN** the accounts are ordered `a`, `b`, `c` (all local) and you add a local repository
- **THEN** its chain is `a`, `b`, `c`

### Requirement: Creating accounts for a remote repo
For a repo on an SSH host, the Repos page SHALL offer to create a Claude Code or Cursor account on that host, so the repo's chain
can be filled with accounts on the same machine.

#### Scenario: Repo on a host with no accounts
- **WHEN** a repo on host `devbox` has no accounts on `devbox`
- **THEN** its card offers to create a Claude Code or Cursor account on `devbox`

### Requirement: Account chain per repository
The system SHALL let you edit each repository's account chain on the Repos page: add an account of the same machine, drag to
reorder, remove. Accounts on another machine than the repo SHALL be refused. A chain account that no longer exists SHALL show "missing". An empty chain SHALL say tasks for the repo can't run
until you add one, and queueing a non-draft task with no picked account on such a repo SHALL be refused.

#### Scenario: Account on another machine
- **WHEN** an account on this computer is added to the chain of a repo on host `devbox`
- **THEN** the change is refused saying it runs on a different machine

#### Scenario: Empty chain
- **WHEN** you queue a task on a repo whose chain is empty and no account is picked
- **THEN** it is refused with ""<repo>" has no accounts in its chain. Add some on the Repos page."

### Requirement: First usable account runs the task
The system SHALL try a task's candidates in order (the task's picked account first, then the repository's chain, each account once)
and run on the first that is on the repo's machine, not logged out and not limited. An account whose status is unknown SHALL be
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
The system SHALL treat a Claude Code run as limited when its stream has a rejected `rate_limit_event`, an assistant error
`rate_limit`, a result with API status 429, or (only when the agent produced no output) a line starting "You've hit your … limit",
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
patterns, case-insensitive. The patterns SHALL be Settings' Cursor `limitPatterns` when not empty, otherwise built-in ones
(usage limit, rate limit, quota, limit reached, hit your/the … limit, out of usage/credits/requests, 429); an invalid pattern SHALL
be ignored.

#### Scenario: Custom patterns replace defaults
- **WHEN** `limitPatterns` is `["plan exhausted"]`
- **THEN** stderr "plan exhausted" is a limit and "usage limit" is not

### Requirement: Limited until its reset time
The system SHALL mark a limited account `limited` with the reason and a `limitedUntil` time: the stream's reset time (seconds or
milliseconds), else a reset time parsed from the limit text ("resets 3:45pm", "resets Mon 12:00am"; today, tomorrow or the next such
weekday), else now plus Settings' `limitCooldownMinutes` (default 60). A limit whose time has passed SHALL read as available.

#### Scenario: Reset from text
- **WHEN** at 2:00pm a run fails with "You've hit your session limit · resets 3:45pm"
- **THEN** the account is limited until 3:45pm today

#### Scenario: No reset time
- **WHEN** a Claude run gets a 429 with no reset time and the cooldown is 60 minutes
- **THEN** the account is limited for 60 minutes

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
candidate account, logging "Stopped after N runs that ended on a usage limit (last: <account>, <reason>)". A finished, stopped or
failed run SHALL reset the count.

#### Scenario: Single account limited twice
- **WHEN** a task's only account hits a limit, the limit is cleared, and it hits the limit again
- **THEN** the task fails with "Stopped after 2 runs that ended on a usage limit"

### Requirement: Logged-out runs
The system SHALL treat a run as logged out on a Claude assistant error `authentication_failed` or API status 401, or, only when the
agent produced no output, on a CLI line like "Not logged in" / "Please run /login" / "OAuth token has expired" (Cursor: "not logged
in", "unauthorized", "401"). It SHALL mark the account logged out, log "Log in again on the Settings page", and fall back.

#### Scenario: Cursor not logged in
- **WHEN** a Cursor run's stderr says "Not logged in"
- **THEN** the account shows logged out and the task moves to the next account

### Requirement: Stale Claude lock folders cleared
The system SHALL, before each local Claude run and each local Claude status check, move Claude's lock folders of that account
(`.oauth_refresh.lock`, `.storage-write.lock` inside its config folder and `<account>.lock` beside it) that are older than one
minute into `cli-config/.stale-locks/`, deleting in place when a move fails, then delete what it can there. It SHALL do nothing
while another run of the account is going on, never touch fresher locks or any other file, and never read inside them.

#### Scenario: Old lock moved
- **WHEN** a local Claude account's `.oauth_refresh.lock` is an hour old and `<account>.lock` was just made
- **THEN** before the run the old one is gone and the fresh one stays

### Requirement: A refused login retries once
The system SHALL, when a local Claude run is refused as logged out and either a stuck lock was cleared or `claude auth status` says
it is logged in, put the task back and retry once on the same account, logging "<account>'s run was refused as logged out; …
Trying once more." If it is refused again while auth status says logged in, the account SHALL be marked logged out with a warning
that logging in again may not help.

#### Scenario: Stuck lock caused the 401
- **WHEN** a run gets a 401 and a stuck `.oauth_refresh.lock` is cleared
- **THEN** the task runs once more on the same account and the account stays available

### Requirement: Session and weekly usage bars
The system SHALL keep the 5-hour session and weekly usage (`five_hour` / `seven_day` of the `unifiedWindows` in each Claude run's
`rate_limit_event`) per account in `.data/usage-limits.json`, written only when a run reports a change and never synced, and show
them under the account on Settings as "Current session" and "This week" bars with percent used and reset time. No login or token
SHALL be read for it, and it SHALL NOT appear in the live output.

#### Scenario: Bars after a run
- **WHEN** a run reports five_hour utilization 0.42 and seven_day 0.8
- **THEN** the account shows "Current session" 42% used and "This week" 80% used in the warning colour

#### Scenario: Window has reset
- **WHEN** a window's reset time has passed
- **THEN** its bar shows 0% and "Reset: updates on the next run"

### Requirement: Account status on Settings
The system SHALL show each account's provider, host badge, status (available, limited with a countdown, logged out, unknown), the
email and plan from the last status check, the last limit reason, and the actions Log in / Log in again, Check, and Clear limit
(only while limited). Clear limit SHALL make the account available at once.

#### Scenario: Clear limit
- **WHEN** you click Clear limit on a limited account
- **THEN** it shows available and waiting tasks may start on it

### Requirement: Deleting an account
The system SHALL delete an account only after confirmation, and refuse while a task runs on it. A local account SHALL be logged out
of its CLI and its config folder deleted (the confirmation warns a local Cursor deletion logs the Cursor CLI out on the whole
computer); a remote account SHALL be removed without touching the server's login. Either way it SHALL leave every chain, every
task's picked account and `usage-limits.json`.

#### Scenario: Remote delete
- **WHEN** you delete `box-claude`
- **THEN** no logout runs on `box` and the account leaves every repo's chain

#### Scenario: Busy account
- **WHEN** you delete an account a task is running on
- **THEN** it is refused with "Task "<id>" is running on account "<id>"…"
