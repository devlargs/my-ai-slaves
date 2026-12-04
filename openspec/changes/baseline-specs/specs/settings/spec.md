# Spec Delta

## Purpose

The Settings page and the Account page: where the user sets what every task starts with (base prompt, concurrency,
committers, CLI commands), and where the app's per-computer and security options live.

## ADDED Requirements

### Requirement: Settings page sections
The Settings page SHALL show, in this order: Subscription accounts, Committers, SSH hosts (only once a repo or subscription runs over SSH), General, Desktop app (only in the desktop app), Security (collapsed) and Data file repairs (only when there are some). The page SHALL use the page header "Settings".

#### Scenario: Browser with no SSH repos
- **WHEN** the user opens Settings in a browser and no repo or subscription has an SSH host
- **THEN** the page shows Subscription accounts, Committers, General and Security, with no SSH hosts or Desktop app section

### Requirement: Subscription accounts section
The Subscription accounts section SHALL list every shown subscription in a drag-sortable list (the order pre-fills new repos' chains), each with its label, provider, SSH host, status, email and plan, a blocked or last-limit note, its usage bars, and Log in / Check / Clear limit / Delete actions, plus a form to add one (label, Runs on, Provider). Their behaviour is the subscriptions and cli-login capabilities'.

#### Scenario: Adding a local account
- **WHEN** the user enters the label `work-claude`, keeps Runs on as this computer and clicks "Add & log in"
- **THEN** the account is created and the login dialog opens for it

#### Scenario: Invalid label
- **WHEN** the label is not lowercase letters, digits, `_` and `-` starting with a letter or digit (at most 64)
- **THEN** the field is marked invalid and the Add button is disabled

### Requirement: Committers
The Committers section SHALL list saved git identities (full name, email, optional label up to 40 characters that git never sees) with Make default, Edit and Delete, and a form to add one. The first committer added SHALL become the default. Name and a valid email are required. Changes SHALL be saved at once, on top of the latest settings, without touching unsaved General edits.

#### Scenario: First committer
- **WHEN** the user adds a committer while none exist
- **THEN** it is saved and marked "default"

#### Scenario: Deleting the default committer
- **WHEN** the user deletes the default committer
- **THEN** there is no default and repos that used it fall back to git config

#### Scenario: Empty list
- **WHEN** there are no committers
- **THEN** the section says tasks commit with the user's git config

### Requirement: Legacy per-repo identities become committers
On startup, a repo that still carries a committer name and email of its own (older versions) SHALL get a matching saved committer (reused when one with the same name and email exists, else added) picked as its committer, and its own name and email cleared.

#### Scenario: Older data folder
- **WHEN** a repo has `committerName: "Ada"` and `committerEmail: "ada@example.com"` and no committer id
- **THEN** after startup Settings lists the committer "Ada" and the repo commits as it

### Requirement: General section with explicit save
The General section SHALL hold a draft and show an "unsaved" badge and an enabled Save button only while the draft differs from what is saved. Saving SHALL keep the committers saved since the section loaded. Settings pulled from another computer SHALL replace the draft only when it has no unsaved edits.

#### Scenario: Unsaved edits survive a synced change
- **WHEN** the user has an unsaved base prompt edit and another computer's settings arrive
- **THEN** the draft keeps the user's edit and the badge still says "unsaved"

### Requirement: Global base prompt setting
The General section SHALL have a "Global base prompt" text area (blank by default) with a fullscreen editor that can save from inside it. Its use in the CLI text is the prompt-assembly capability's.

#### Scenario: Editing fullscreen
- **WHEN** the user opens the fullscreen editor, edits the base prompt and saves there
- **THEN** the setting is saved as if Save were clicked in the section

### Requirement: Concurrency and limit cooldown
The General section SHALL set "Max tasks running at once (across repos)" (1 to 16, default 2) and "Limit cooldown when no reset time is reported (minutes)" (at least 1, default 60): how long a limited subscription is skipped when its CLI reported no reset time. Saving SHALL re-run the scheduler so a higher limit starts waiting tasks at once.

#### Scenario: Raising the limit
- **WHEN** two tasks run, one waits "for a free slot", and the user saves a maximum of 3
- **THEN** the waiting task starts without waiting for a run to end

### Requirement: Commit graph avatars toggle
The General section SHALL have a switch "Show author avatars in the commit graph", off by default; while off, authors show as initials and nothing leaves the computer. How avatars are fetched is the security capability's.

#### Scenario: Default
- **WHEN** a new data folder is used
- **THEN** the switch is off

### Requirement: Issue polling setting
The General section SHALL have an "Allow issue polling" switch (off by default) with a help tooltip, and an "Every N minutes" field (1 to 1440, default 2) that is disabled while the switch is off. Turning polling on and saving SHALL poll at once. What polling does is the github-issues capability's.

#### Scenario: Turning polling on
- **WHEN** the user turns "Allow issue polling" on and saves
- **THEN** every repo with issue import on is checked right away

### Requirement: Per-CLI settings
The General section SHALL show a "Claude Code" group only once a Claude subscription exists and a "Cursor Agent" group only once a Cursor subscription exists. Each SHALL set the CLI binary (default `claude` / `agent`), the model (blank = the CLI's default) and the permission mode (Claude: auto, acceptEdits, manual, dontAsk, plan, bypassPermissions, default auto; Cursor: auto-review, allowlist, force, default auto-review).

#### Scenario: Only Claude accounts
- **WHEN** every subscription is a Claude one
- **THEN** only the Claude Code group is shown

### Requirement: Settings are validated on save
`PUT /api/settings` SHALL validate the body against the settings schema and answer 400 on an invalid value or when two committers share an id. A default committer id that names no saved committer SHALL be stored as none. The saved settings SHALL get a new `updatedAt` and be returned. Cloud sync's pulled settings SHALL go through the same save.

#### Scenario: Out-of-range concurrency
- **WHEN** the client saves `maxParallelTasks: 20`
- **THEN** the response is 400 and nothing is saved

#### Scenario: Stale default committer
- **WHEN** the client saves a `defaultCommitterId` not among `committers`
- **THEN** the settings are saved with no default committer

### Requirement: Security section
Settings SHALL include the Security section described by the visibility capability, below Desktop app.

#### Scenario: Position
- **WHEN** the user scrolls Settings in the desktop app
- **THEN** Security follows Desktop app

### Requirement: Data file repairs section
When files were repaired or backed up at startup, Settings SHALL show each one's file name, what happened (reset to blank, invalid entries dropped and kept the rest, or copied before the first cloud sync), the reason and the backup path; titled "Data file backups" when all are pre-sync copies, else "Repaired data files".

#### Scenario: Corrupt file at startup
- **WHEN** `queue.json` could not be read at startup
- **THEN** Settings shows "queue.json: couldn't be read, so it was reset to blank" with the backup's path

### Requirement: Account page
The Account page SHALL show the header "Account" ("Sign in to keep your settings the same on every computer.") and the Cloud sync card, whose behaviour is the cloud-sync capability's.

#### Scenario: Opening Account
- **WHEN** the user opens the Account page
- **THEN** it shows the Account header and the Cloud sync card only
