# Spec Delta

## Purpose

Lets one data folder on a synced drive be opened by both a Mac and a PC, each keeping its own repo paths, CLI
commands, subscription status, logins and cloud sync identity, while the queue, history and lists stay shared.

## ADDED Requirements

### Requirement: The folder's own platform
The system SHALL treat one platform (`mac`, `windows` or `linux`) as the data folder's own ("root"). The platform that creates a new data folder SHALL record itself as root in `platforms.json` at once. Once `platforms.json` names a root, that root SHALL never change.

#### Scenario: New folder
- **WHEN** a Mac starts the app on an empty data folder
- **THEN** `platforms.json` is written with `root: "mac"`

#### Scenario: Recorded root kept
- **WHEN** `platforms.json` says `root: "mac"` and a PC opens the folder after adding repos and accounts to it
- **THEN** the root is still `mac` on every later start, on either computer

### Requirement: Root of an older folder worked out
For a used folder with no recorded root, the system SHALL take as root, in this order: the platform the first local subscription was added on (read from its `configDir` separator); else `cloud.json`'s machine name (`Mac` or `PC`); else the platform most local repo paths are written for (`C:\…` = windows, `/Users/…` = mac, `/home/…` = linux); else this platform. It SHALL write that root to `platforms.json` only when it is not this platform.

#### Scenario: First subscription added on a PC
- **WHEN** a Mac opens an older folder whose first local subscription has `configDir` `cli-config\work`
- **THEN** the folder's root is `windows`, the Mac keeps its own part in `.data/mac/`, and `platforms.json` records `root: "windows"`

#### Scenario: Only repo paths tell
- **WHEN** a Mac opens an older folder with no subscriptions and no `cloud.json` whose repos have paths like `C:\code\app`
- **THEN** the folder's root is `windows`

#### Scenario: Worked out as this platform
- **WHEN** a Mac opens an older folder whose first subscription has `configDir` `cli-config/work`
- **THEN** the folder is the Mac's and no `platforms.json` is written

### Requirement: Root platform keeps the files as they are
The root platform SHALL read and write the folder's files exactly as a folder used by one platform only; a folder that only one platform ever opened SHALL get no new file or folder.

#### Scenario: Single-platform folder unchanged
- **WHEN** a Mac opens its own existing folder a second time
- **THEN** the set of files and folders in the data folder is the same as before the start
- **AND** no `mac/` folder is created

### Requirement: Other platform's own part
A platform that is not the folder's root SHALL keep in `.data/<platform>/` its `repos.json` (repo paths), `accounts.json` (subscription status), `settings.json` (CLI commands), `cloud.json`, `cloud-session.json`, `ssh-hosts.json` and `cli-config/<account>/` (its CLI logins). Everything else (queue, history, activity, prompts, attachments, repo prompts, the repo and subscription lists, other settings) SHALL be shared.

#### Scenario: PC opens a Mac's folder
- **WHEN** a PC opens a folder whose root is `mac`
- **THEN** its CLI logins are under `.data/windows/cli-config/`, its cloud sync files are `.data/windows/cloud.json` and `.data/windows/cloud-session.json`
- **AND** it does not read the Mac's `cloud.json` machine id or Firebase login

### Requirement: Merged view of shared files
The system SHALL show the other platform's repos, subscriptions and settings with its own part merged in, and SHALL write its edits back split: its own values into `.data/<platform>/`, everything else into the shared file, leaving the root platform's values in the shared file unchanged. Overlapping edits SHALL all land, and a failed edit SHALL NOT stop the ones after it.

#### Scenario: Repo path set on the PC
- **WHEN** the PC sets repo `app`'s path to `C:\code\app` in a folder whose root is `mac`
- **THEN** the PC sees `C:\code\app`
- **AND** the shared `repos.json` still holds the Mac's `/Users/me/code/app`, which the Mac keeps seeing

#### Scenario: Shared setting stays shared
- **WHEN** the PC changes the CLI command for Claude Code and the parallel task limit
- **THEN** the Mac keeps its own CLI command and sees the new parallel task limit

### Requirement: Repo paths per platform
On the non-root platform, a local repo's path SHALL be its own from `.data/<platform>/repos.json` when it has set one, else the shared path. A repo first added on the non-root platform SHALL also put its path in the shared file (the only path there is). An SSH repo SHALL keep one shared path for every platform.

#### Scenario: Repo added on the PC
- **WHEN** the PC adds repo `pc-only` at `C:\code\pc-only`
- **THEN** the Mac lists `pc-only` with path `C:\code\pc-only` until it sets its own

### Requirement: Subscription status per platform
On the non-root platform, each local subscription's `status`, `limitedUntil` and `lastLimitReason` SHALL be its own (status `unknown` until checked there); a remote (SSH) subscription's status SHALL be shared, the same from every computer.

#### Scenario: Logged out on the PC only
- **WHEN** subscription `work` is available on the Mac and the PC opens the folder for the first time
- **THEN** the PC shows `work` with status `unknown` until its login check, and the Mac still shows it available

### Requirement: CLI commands per platform
On the non-root platform, each CLI's command SHALL be its own when it has set one; otherwise the shared command SHALL be used when it is a bare command (like `claude`) or a path for this platform, and the default command (`claude`, `agent`) otherwise.

#### Scenario: Mac's Homebrew path on a PC
- **WHEN** the shared settings have Claude Code's command `/opt/homebrew/bin/claude` and a PC opens the folder
- **THEN** the PC uses `claude`

### Requirement: Per-platform login folders created on use
On the non-root platform, the system SHALL create `.data/<platform>/cli-config/` when it opens the folder and each subscription's own login folder under it when that subscription is first used there, and SHALL never assume a folder under the data folder exists on this computer.

#### Scenario: First run of a synced subscription on the PC
- **WHEN** the PC first checks the login of subscription `work` in a folder whose root is `mac`
- **THEN** `.data/windows/cli-config/work/` is created before the CLI is started

### Requirement: Running tasks belong to the platform running them
A task SHALL record the platform it is running on (`runningOn`) when it starts. On startup, the system SHALL only resume or mark interrupted the running tasks that this platform runs (or, with none recorded, the root platform's); another platform's running tasks SHALL be left as they are.

#### Scenario: Mac restarts while the PC runs a task
- **WHEN** a task with `runningOn: "windows"` is running and the Mac's server starts
- **THEN** the Mac leaves that task's status as running and does not mark it interrupted
