## MODIFIED Requirements

### Requirement: List a repo's package.json scripts
The Repos page SHALL show, in a Scripts tab of each repo (`repo-management` › "Tabs on an opened repo"), the scripts from the package.json at the repo's root, in file order, each as `<package manager> run <name>` with its command. The package manager SHALL be the one named in package.json's `packageManager`, else the one whose lockfile is present (pnpm, yarn, bun), else npm.

#### Scenario: pnpm repo
- **WHEN** a repo has `pnpm-lock.yaml` and no `packageManager` field
- **THEN** its scripts show as `pnpm run <name>`

#### Scenario: No package.json
- **WHEN** the repo's root has no package.json
- **THEN** the section says "No package.json at the repo's root."

#### Scenario: Invalid package.json
- **WHEN** package.json is not valid JSON
- **THEN** the section shows "The repo's package.json isn't valid JSON."

### Requirement: Repos with running scripts open on the Repos page
The Repos page SHALL report which repos have a script running, so their cards start expanded in list view and their tiles show a running marker in grid view (`repo-management` › "Repo tiles in grid view"), and the Scripts tab SHALL show "<n> running", whichever tab is open (on windows under 640 px, a live dot with that text for screen readers).

#### Scenario: Header count
- **WHEN** one of a repo's scripts runs
- **THEN** its Scripts tab shows "1 running"

#### Scenario: Running marker on a tile
- **WHEN** the Repos page opens in grid view while a script of `app` is running
- **THEN** the `app` tile shows the running marker
