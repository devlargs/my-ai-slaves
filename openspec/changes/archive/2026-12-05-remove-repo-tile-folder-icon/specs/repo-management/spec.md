## MODIFIED Requirements

### Requirement: Repo tiles in grid view
In grid view each shown repo SHALL be a tile showing its display name, labels, SSH host and base branch, with its path as a tooltip, and the commit graph button (`commit-graph`). A tile SHALL NOT show a folder icon. A tile SHALL be dimmed with a warning icon when the repo is unreachable, SHALL show "path not set" when its path isn't set on this computer, and SHALL show a running marker when one of its scripts runs.

#### Scenario: Tile content
- **WHEN** repo `app` labelled "Personal", on host `dev`, base branch `main`, is shown in grid view
- **THEN** its tile shows "app", the "Personal" label, `dev` and `main`, and no folder icon

#### Scenario: Unreachable tile
- **WHEN** a repo's folder is missing
- **THEN** its tile is dimmed with a warning icon giving the reason
