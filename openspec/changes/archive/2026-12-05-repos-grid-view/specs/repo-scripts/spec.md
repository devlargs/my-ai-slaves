## MODIFIED Requirements

### Requirement: Repos with running scripts open on the Repos page
The Repos page SHALL report which repos have a script running, so their cards start expanded in list view and their tiles show a running marker in grid view (`repo-management` › "Repo tiles in grid view"), and the Scripts section header SHALL show "<n> running".

#### Scenario: Header count
- **WHEN** one of a repo's scripts runs
- **THEN** its Scripts header shows "1 running"

#### Scenario: Running marker on a tile
- **WHEN** the Repos page opens in grid view while a script of `app` is running
- **THEN** the `app` tile shows the running marker
