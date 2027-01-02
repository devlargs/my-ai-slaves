# repo-management Specification

## Purpose

Let the user register the git repositories tasks run in, on this computer or on an SSH host, and keep each one's display name, labels, base branch, committer and reachability on the Repos page.

## Requirements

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

### Requirement: Folder browser
The Register card SHALL offer a folder browser for this computer that lists sub-folders (hidden ones left out, sorted by name), marks which are git repositories, and moves up to the parent folder. A folder that can't be read SHALL be refused with "Can't open <path>". On Windows the level above a drive root SHALL list the drives that exist, skipping `A:` and `B:`. Registering and browsing on an SSH host is defined in `remote-repos` › "Registering a repo on an SSH host".

#### Scenario: Browse marks repositories
- **WHEN** the user opens the browser on a folder containing `app` (with `.git`) and `notes`
- **THEN** both are listed and only `app` is marked as a git repository

#### Scenario: Windows drive list
- **WHEN** on Windows the user goes up from `C:\`
- **THEN** the browser lists the existing drives (`C:`, `D:`, ...), never `A:` or `B:`

#### Scenario: Unreadable folder
- **WHEN** the user browses a folder they have no permission to read
- **THEN** the browser shows "Can't open <path>"

### Requirement: One registration per folder
The system SHALL refuse to register a folder that is already registered on the same machine, naming the existing repo's id. When that repo is hidden the refusal names nothing (`visibility` › "Taken names do not reveal hidden items").

#### Scenario: Same folder twice
- **WHEN** the user registers a folder already registered as `app`
- **THEN** registration is refused with `Already registered as "app".`

### Requirement: Set or move a repo's folder on this computer
The system SHALL let the user set a local repo's folder on this computer (`POST /api/repos/:id/path`) when it moved, is wrong, or has no path here yet (`cloud-sync` › "Repo paths are per machine"), checked like a new repo's, saving its top folder; the repo then counts as reachable. It SHALL be refused with 409 while a task runs in the repo or when another repo has the folder (named only when shown, see `visibility`), and with 400 for an SSH repo.

#### Scenario: Folder moved
- **WHEN** the user points repo `app` at `/Users/me/work/app`, where the checkout now lives
- **THEN** `app` is saved with that folder, shows as available, and its queued task can start

#### Scenario: Task running
- **WHEN** a task is running in `app` and the user sets its folder
- **THEN** the request is refused with 409 "A task is running in this repo. Let it finish first."

#### Scenario: SSH repo
- **WHEN** the user sets the folder of a repo on host `dev`
- **THEN** the request is refused with 400, saying its path is the same on every machine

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
- **THEN** in list view its card on the Repos page is expanded, and in grid view the page opens that repo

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
The user SHALL be able to add and remove labels on a repo (at most 20 labels, at most 40 characters each). Labels SHALL be trimmed with inner spaces collapsed, blanks dropped, and duplicates ignoring case removed (first spelling wins). On the Repos page, adding a label another repo has in a different case SHALL reuse that spelling (labels saved through the API or cloud sync are only cleaned up). Labels SHALL NOT be sent to a CLI. The editor SHALL suggest labels other repos use.

#### Scenario: Case-insensitive label
- **WHEN** a repo has "Company" and the user adds "company" to another repo
- **THEN** the second repo gets "Company"

#### Scenario: Too many labels
- **WHEN** a repo is saved with 21 labels
- **THEN** the change is refused with 400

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
Each repo SHALL have a "Commit as" choice among the committers saved in Settings, or the default (the Settings default committer, else the user's git config). A committer that no longer exists SHALL be refused when picked and SHALL fall back to the default when deleted later. A name and email saved on a repo by an older version SHALL be moved once into Settings' committers and picked for the repo.

#### Scenario: Pick a committer
- **WHEN** the user picks "Work · Me <me@work.com>" for a repo
- **THEN** that repo's tasks commit with that identity (see security for how it is passed)

#### Scenario: Legacy identity
- **WHEN** a repo still has a name and email from an older build
- **THEN** on startup a matching committer is created in Settings (or reused) and the repo picks it

### Requirement: Reachability check every minute
The system SHALL check every repo's reachability at startup and every minute (see "Reachability checks slow down in the background"): a local repo is reachable when its folder has `.git` (else git confirms it is a repository), a remote repo when git answers over ssh within 20 seconds. A failure SHALL mark the repo unreachable with the reason ("Folder not found: <path>" for a missing local folder), and a failure while using a repo SHALL mark it unreachable at once.

#### Scenario: Folder deleted
- **WHEN** a registered local repo's folder is removed while the app is in use
- **THEN** within a minute the repo is unreachable with "Folder not found: <path>"

#### Scenario: Host that hangs
- **WHEN** a remote repo's host accepts the connection but git doesn't answer within 20 seconds
- **THEN** the repo is marked unreachable

#### Scenario: Back again
- **WHEN** an unreachable repo becomes reachable at a later check
- **THEN** it shows as available and its waiting tasks can start

### Requirement: Unreachable repos are disabled and their tasks wait
An unreachable repo SHALL show a warning icon with the reason, "Tasks for it wait and start once it's back", a "Check again" button that re-checks at once, and its settings dimmed and locked except its repo prompts (see `repo-prompts`). Its queued tasks SHALL wait with the note "Unable to load <name> at this time (<reason>). Retrying automatically." instead of failing. The page SHALL refresh reachability every 30 seconds while the window is shown.

#### Scenario: Task for an unreachable repo
- **WHEN** a task is queued for an unreachable repo
- **THEN** it does not start and shows the "Retrying automatically" note

#### Scenario: Check again
- **WHEN** the user clicks Check again
- **THEN** the repo is re-checked at once and its card updates

### Requirement: Remove a repository
The user SHALL be able to remove a repo after confirming. Removing SHALL unregister it, delete its repo prompts file, and stop its running scripts, and SHALL NOT touch the repository on disk. A repo used by any task on the queue or in a backlog (as main or other repo) SHALL NOT be removed; the refusal SHALL list those tasks.

#### Scenario: Remove
- **WHEN** the user removes a repo with no queued tasks
- **THEN** it disappears from the app, its prompts are deleted and its folder is unchanged

#### Scenario: Tasks still queued
- **WHEN** the user removes a repo that has a pending task
- **THEN** removal is refused, naming the task and its status, and its running scripts keep running

#### Scenario: Items still in the backlog
- **WHEN** the user removes a repo that has a backlog item
- **THEN** removal is refused, naming the item as backlog and pointing to the Backlogs tab

### Requirement: Repos page layout
Repo cards SHALL start collapsed each time the page opens, except repos with a script running, and SHALL offer Expand all / Collapse all. A collapsed card SHALL show the name, labels, SSH host, path, base branch and account chain. A link to `#/repos?repo=<id>` SHALL expand and scroll to that repo. Hidden repos SHALL NOT be listed (see visibility). This is the List view; the page also has a Grid view ("Repos page views").

#### Scenario: Deep link
- **WHEN** the user opens `#/repos?repo=app` in list view
- **THEN** the `app` card is expanded and scrolled into view

#### Scenario: Running script
- **WHEN** the Repos page opens in list view while a script of `app` is running
- **THEN** the `app` card starts expanded

### Requirement: Time limits for git on a repo
Git commands the app runs on a repo SHALL be stopped and reported as failed when they run too long: 20 seconds for the reachability check, 30 seconds for registering a repo, reading its base branch and browsing folders, and 2 minutes for any other git command unless its own capability gives a longer limit (`commit-graph-actions` › "Time limits for graph actions").

#### Scenario: Registering on a slow folder
- **WHEN** git takes more than 30 seconds to answer while a repo is being registered
- **THEN** registration fails with the error and nothing is saved

### Requirement: Repos page views
The Repos page SHALL offer a Grid / List view switch next to the label filter. Grid SHALL be the default, and the picked view SHALL be remembered across visits. Both views SHALL show the same repos in the same order with the same label filter applied, and SHALL work from 320px wide. Expand all / Collapse all SHALL be offered in List view only.

#### Scenario: First visit
- **WHEN** the user opens the Repos page for the first time
- **THEN** the repos are shown as a grid of folder tiles

#### Scenario: View remembered
- **WHEN** the user picks List, leaves the Repos page and comes back
- **THEN** the repos are shown as the list of cards

#### Scenario: Filter applies to the grid
- **WHEN** the user picks the "Personal" chip in grid view
- **THEN** only tiles of repos with the label "Personal" (any case) are shown

### Requirement: Repo tiles in grid view
In grid view each shown repo SHALL be a tile showing its display name, labels, SSH host and base branch, with its path as a tooltip, and the commit graph button (`commit-graph`). A tile SHALL NOT show a folder icon. A tile SHALL be dimmed with a warning icon when the repo is unreachable, SHALL show "path not set" when its path isn't set on this computer, and SHALL show a running marker when one of its scripts runs.

#### Scenario: Tile content
- **WHEN** repo `app` labelled "Personal", on host `dev`, base branch `main`, is shown in grid view
- **THEN** its tile shows "app", the "Personal" label, `dev` and `main`, and no folder icon

#### Scenario: Unreachable tile
- **WHEN** a repo's folder is missing
- **THEN** its tile is dimmed with a warning icon giving the reason

### Requirement: Open a repo from the grid
Clicking a tile (or pressing Enter on it) SHALL replace the grid with that repo's full, expanded card and an "All repositories" button that goes back to the grid; the page's intro and the Register card SHALL be hidden meanwhile, keeping what was typed in the card. A link to `#/repos?repo=<id>` in grid view SHALL open that repo the same way. Removing the opened repo SHALL go back to the grid. Unsaved edits in a repo opened earlier in the visit SHALL be kept when going back and opening it again.

#### Scenario: Open and go back
- **WHEN** the user clicks the `app` tile, then "All repositories"
- **THEN** the page shows `app`'s card with all its settings in tabs and no Register card, then the grid with the Register card again

#### Scenario: Deep link in grid view
- **WHEN** the user opens `#/repos?repo=app` in grid view
- **THEN** the page shows `app`'s expanded card

#### Scenario: Remove from the opened repo
- **WHEN** the user removes the opened repo
- **THEN** the page goes back to the grid without that repo

### Requirement: Change a repo's folder from its card
Every local repo's card SHALL offer a "Folder" field with a folder browser and Change, also while its folder is fine. When the repo had a folder here, a name equal to the old folder's name SHALL become the new folder's name (a custom name is kept), and a base branch that is not a commit in the new folder SHALL be detected again as for a new repo. Other settings, prompts and scripts SHALL be kept.

#### Scenario: Registered from the wrong folder
- **WHEN** repo `app` (name "app", base branch `develop`) is pointed at `/Users/me/code/site`, a checkout with no `develop` branch whose `origin/HEAD` is `main`
- **THEN** the repo keeps its id, labels and account chain, is named "site", and its base branch is `main`

#### Scenario: Custom name kept
- **WHEN** repo `app` renamed "Client app" is pointed at another folder
- **THEN** it is still named "Client app"

#### Scenario: SSH repo card
- **WHEN** the user opens the card of a repo on host `dev`
- **THEN** it shows no Folder field

### Requirement: Reachability checks slow down in the background
The periodic reachability check SHALL run every minute while a window of the app is active or a shown repo is unreachable, and every 5 minutes otherwise; a window becoming active SHALL check at once when the last check is over a minute old. Repos hidden on this computer SHALL be left out of the periodic check.

#### Scenario: App left in the background
- **WHEN** no window of the app is active and every repo is reachable
- **THEN** repos are checked only every 5 minutes, and at once when a window becomes active again

#### Scenario: Unreachable repo while in the background
- **WHEN** no window is active and a repo with waiting tasks is unreachable
- **THEN** it is still checked every minute, so its tasks start soon after it is back

#### Scenario: Hidden repo
- **WHEN** a repo is hidden on this computer
- **THEN** the periodic check doesn't contact it

### Requirement: Tabs on an opened repo
An expanded repo card SHALL show one of five tabs at a time: Repo prompts, Scripts, Backlogs (`repo-backlog`), GitHub issues and Settings (name, labels, base branch, account chain, committer and, for a local repo, its folder). Repo prompts SHALL be picked first. Switching tabs SHALL keep unsaved edits. A field that is saved with a button SHALL show that button only while the field differs from what is saved.

#### Scenario: Open a repo
- **WHEN** the user opens repo `app`, which has 2 repo prompts
- **THEN** its card shows the Repo prompts tab, marked 2, with the prompts, and none of the other tabs' settings

#### Scenario: Unsaved edit survives a tab switch
- **WHEN** the user types a new name in Settings without saving, looks at Scripts and comes back to Settings
- **THEN** the typed name is still in the field with its Save button

#### Scenario: Nothing to save
- **WHEN** the user opens the Settings tab and changes nothing
- **THEN** no Save button shows next to the name or the base branch

### Requirement: Repo tab counts and narrow screens
The Repo prompts, Scripts and Backlogs tabs SHALL show how many the repo has where there is room (from 640 px wide). Every tab SHALL be reachable from 320 px wide.

#### Scenario: Backlog count
- **WHEN** the user opens repo `app`, which has 3 backlog items, in a wide window
- **THEN** its Backlogs tab is marked 3

#### Scenario: Narrow window
- **WHEN** the window is 320 px wide
- **THEN** the tabs show no counts and the row scrolls sideways to the ones that don't fit
