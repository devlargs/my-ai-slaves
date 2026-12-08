## MODIFIED Requirements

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

## ADDED Requirements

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
