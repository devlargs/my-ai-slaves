# Spec Delta

## Purpose

Let the user register the git repositories tasks run in, on this computer or on an SSH host, and keep each one's display name, labels, base branch, committer and reachability on the Repos page.

## ADDED Requirements

### Requirement: Register a local repository
The system SHALL register a repo on this computer from an absolute folder path (a leading `~` is expanded), typed or picked in a folder browser. It SHALL resolve the folder to its real path and to the top of its git checkout, and save that top folder. A relative path, a missing folder, or a folder that is not in a git repository SHALL be refused with a message saying which.

#### Scenario: Subfolder of a checkout
- **WHEN** the user registers `/Users/me/code/app/src`, inside the checkout `/Users/me/code/app`
- **THEN** the repo is saved with path `/Users/me/code/app` and name `app`

#### Scenario: Not a git repository
- **WHEN** the user registers a folder that is not in a git checkout
- **THEN** registration is refused with "Not a git repository: <path>"

#### Scenario: Relative path
- **WHEN** the user registers `code/app`
- **THEN** registration is refused and asks for an absolute path, with an example for this OS

### Requirement: Register a repository on an SSH host
The system SHALL register a repo on an SSH host picked from the user's `~/.ssh/config` aliases, from an absolute path or a `~` path on that server, resolving it to the checkout's top folder with git run on the server (see remote-repos). An unreachable host and a non-git folder SHALL be refused with different messages.

#### Scenario: Host unreachable
- **WHEN** the user registers a path on a host the ssh connection to which fails
- **THEN** registration is refused with "Unable to reach <host>: <reason>"

#### Scenario: Folder on the server is not a repository
- **WHEN** ssh works but the path is not a git checkout
- **THEN** registration is refused with "Not a git repository on <host>: <path> (<reason>)"

### Requirement: Folder browser
The Register card SHALL offer a folder browser for this computer or the picked SSH host that lists sub-folders (hidden ones left out, sorted by name), marks which are git repositories, and moves up to the parent folder. On Windows the level above a drive root SHALL list the existing drives.

#### Scenario: Browse marks repositories
- **WHEN** the user opens the browser on a folder containing `app` (with `.git`) and `notes`
- **THEN** both are listed and only `app` is marked as a git repository

#### Scenario: Windows drive list
- **WHEN** on Windows the user goes up from `C:\`
- **THEN** the browser lists the existing drives (`C:`, `D:`, ...)

### Requirement: One registration per folder
The system SHALL refuse to register a folder that is already registered on the same machine, naming the existing repo's id unless that repo is hidden.

#### Scenario: Same folder twice
- **WHEN** the user registers a folder already registered as `app`
- **THEN** registration is refused with `Already registered as "app".`

#### Scenario: Folder of a hidden repo
- **WHEN** the folder already belongs to a hidden repo
- **THEN** registration is refused with "That folder is already registered." without naming it

### Requirement: New repo defaults
A new repo SHALL get an id slugified from its folder name (made unique with `-2`, `-3`, ...), the folder name as its display name, a base branch detected from `origin/HEAD`, else `main` or `master`, else the current branch, else `main`, an account chain pre-filled with the accounts on the same machine, no labels, the default committer, issue import Off, and an empty repo prompt list.

#### Scenario: Id collision
- **WHEN** a second folder named `app` is registered
- **THEN** its id is `app-2`

#### Scenario: Base branch from origin
- **WHEN** the checkout's `origin/HEAD` points at `origin/develop`
- **THEN** the new repo's base branch is `develop`

#### Scenario: Opened after registering
- **WHEN** a repo is registered
- **THEN** its card on the Repos page is expanded

### Requirement: Display name without touching the folder
The user SHALL be able to rename a repo on the Repos page. The name SHALL change only how the app shows it; the folder on disk SHALL NOT be renamed or moved. A blank name SHALL go back to the folder's name. Tasks and History SHALL show the display name.

#### Scenario: Rename
- **WHEN** the user renames repo `app` to "Client app"
- **THEN** the app shows "Client app" and the folder `/Users/me/code/app` keeps its name

#### Scenario: Blank name
- **WHEN** the user saves an empty name
- **THEN** the repo's name becomes its folder name

### Requirement: Base branch
The user SHALL be able to change a repo's base branch (the branch a task's diff compares against when the agent moves to another branch, see task-review). A name that is not a commit in the repo SHALL be refused.

#### Scenario: Unknown branch
- **WHEN** the user sets the base branch to `nope` which doesn't exist
- **THEN** the change is refused with `Branch "nope" not found in <path>.`

### Requirement: Repo labels
The user SHALL be able to add and remove labels on a repo (at most 40 characters each). Labels SHALL be trimmed with inner spaces collapsed, blanks dropped, and duplicates ignoring case removed (first spelling wins); adding a label another repo has in a different case SHALL reuse that spelling. Labels SHALL be used only in the app and SHALL NOT be sent to a CLI. The editor SHALL suggest labels other repos use.

#### Scenario: Case-insensitive label
- **WHEN** a repo has "Company" and the user adds "company" to another repo
- **THEN** the second repo gets "Company"

#### Scenario: Labels not sent
- **WHEN** a task runs in a labelled repo
- **THEN** the label text appears nowhere in the prompt (see prompt-assembly)

### Requirement: Filter the Repos page by label
The Repos page SHALL offer filter chips "All", one per label in use (with how many repos have it, sorted by name) and "No label" (when some repo has none). The picked filter SHALL be remembered across visits. The list SHALL be sorted by display name.

#### Scenario: Filter by label
- **WHEN** the user picks the "Personal" chip
- **THEN** only repos with the label "Personal" (any case) are listed

#### Scenario: Filter remembered
- **WHEN** the user leaves the Repos page and comes back
- **THEN** the last picked filter is still applied

### Requirement: Label colours
Each label SHALL have one colour shared by every repo that has it (gray, coral, amber, green, teal, blue, violet or pink; gray = plain, the default). Colours SHALL be matched ignoring case, set by clicking a label or from the label colours button, and kept when a label is no longer used so it comes back with its colour.

#### Scenario: Colour applies everywhere
- **WHEN** the user sets "Company" to blue on one repo
- **THEN** every repo's "Company" label shows blue

#### Scenario: Back to gray
- **WHEN** the user picks gray for a label
- **THEN** its saved colour is removed and it shows as a plain pill

### Requirement: Committer per repo
Each repo SHALL have a "Commit as" choice among the committers saved in Settings, or the default (the Settings default committer, else the user's git config). A committer that no longer exists SHALL be refused when picked and SHALL fall back to the default when deleted later. Older per-repo name and email fields SHALL be moved once into Settings' committers and picked for the repo.

#### Scenario: Pick a committer
- **WHEN** the user picks "Work · Me <me@work.com>" for a repo
- **THEN** that repo's tasks commit with that identity (see security for how it is passed)

#### Scenario: Legacy identity
- **WHEN** a repo still has a name and email from an older build
- **THEN** on startup a matching committer is created in Settings (or reused) and the repo picks it

### Requirement: Reachability check every minute
The system SHALL check every repo's reachability at startup and every minute: a local repo is reachable when its folder has `.git` (else git confirms it is a repository), a remote repo when git answers over ssh. A failure SHALL mark the repo unreachable with the reason ("Folder not found: <path>" for a missing local folder), and a failure while using a repo SHALL mark it unreachable at once.

#### Scenario: Folder deleted
- **WHEN** a registered local repo's folder is removed
- **THEN** within a minute the repo is unreachable with "Folder not found: <path>"

#### Scenario: Back again
- **WHEN** an unreachable repo becomes reachable at a later check
- **THEN** it shows as available and its waiting tasks can start

### Requirement: Unreachable repos are disabled and their tasks wait
An unreachable repo SHALL show a warning icon with the reason, "Tasks for it wait and start once it's back", a "Check again" button that re-checks at once, and its settings dimmed and locked. Its queued tasks SHALL wait with the note "Unable to load <name> at this time (<reason>). Retrying automatically." instead of failing. The page SHALL refresh reachability every 30 seconds while the window is shown.

#### Scenario: Task for an unreachable repo
- **WHEN** a task is queued for an unreachable repo
- **THEN** it does not start and shows the "Retrying automatically" note

#### Scenario: Check again
- **WHEN** the user clicks Check again
- **THEN** the repo is re-checked at once and its card updates

### Requirement: Remove a repository
The user SHALL be able to remove a repo after confirming. Removing SHALL unregister it, delete its repo prompts file, and stop its running scripts, and SHALL NOT touch the repository on disk. A repo used by any task on the queue (as main or other repo) SHALL NOT be removed; the refusal SHALL list those tasks.

#### Scenario: Remove
- **WHEN** the user removes a repo with no queued tasks
- **THEN** it disappears from the app, its prompts are deleted and its folder is unchanged

#### Scenario: Tasks still queued
- **WHEN** the user removes a repo that has a pending task
- **THEN** removal is refused, naming the task and its status, and its running scripts keep running

### Requirement: Repos page layout
Repo cards SHALL start collapsed each time the page opens, except repos with a script running, and SHALL offer Expand all / Collapse all. A collapsed card SHALL show the name, labels, SSH host, path, base branch and account chain. A link to `#/repos?repo=<id>` SHALL expand and scroll to that repo. Hidden repos SHALL NOT be listed (see visibility).

#### Scenario: Deep link
- **WHEN** the user opens `#/repos?repo=app`
- **THEN** the `app` card is expanded and scrolled into view

#### Scenario: Running script
- **WHEN** the Repos page opens while a script of `app` is running
- **THEN** the `app` card starts expanded
