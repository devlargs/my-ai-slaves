## MODIFIED Requirements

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

### Requirement: Repos page layout
Repo cards SHALL start collapsed each time the page opens, except repos with a script running, and SHALL offer Expand all / Collapse all. A collapsed card SHALL show the name, labels, SSH host, path, base branch and account chain. A link to `#/repos?repo=<id>` SHALL expand and scroll to that repo. Hidden repos SHALL NOT be listed (see visibility). This is the List view; the page also has a Grid view ("Repos page views").

#### Scenario: Deep link
- **WHEN** the user opens `#/repos?repo=app` in list view
- **THEN** the `app` card is expanded and scrolled into view

#### Scenario: Running script
- **WHEN** the Repos page opens in list view while a script of `app` is running
- **THEN** the `app` card starts expanded

## ADDED Requirements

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
In grid view each shown repo SHALL be a folder tile showing a folder icon, its display name, labels, SSH host and base branch, with its path as a tooltip, and the commit graph button (`commit-graph`). A tile SHALL be dimmed with a warning icon when the repo is unreachable, SHALL show "path not set" when its path isn't set on this computer, and SHALL show a running marker when one of its scripts runs.

#### Scenario: Tile content
- **WHEN** repo `app` labelled "Personal", on host `dev`, base branch `main`, is shown in grid view
- **THEN** its tile shows "app", the "Personal" label, `dev` and `main`

#### Scenario: Unreachable tile
- **WHEN** a repo's folder is missing
- **THEN** its tile is dimmed with a warning icon giving the reason

### Requirement: Open a repo from the grid
Clicking a tile (or pressing Enter on it) SHALL replace the grid with that repo's full, expanded card and an "All repositories" button that goes back to the grid. A link to `#/repos?repo=<id>` in grid view SHALL open that repo the same way. Removing the opened repo SHALL go back to the grid. Unsaved edits in a repo opened earlier in the visit SHALL be kept when going back and opening it again.

#### Scenario: Open and go back
- **WHEN** the user clicks the `app` tile, then "All repositories"
- **THEN** the page shows `app`'s card with all its settings, then the grid again

#### Scenario: Deep link in grid view
- **WHEN** the user opens `#/repos?repo=app` in grid view
- **THEN** the page shows `app`'s expanded card

#### Scenario: Remove from the opened repo
- **WHEN** the user removes the opened repo
- **THEN** the page goes back to the grid without that repo
