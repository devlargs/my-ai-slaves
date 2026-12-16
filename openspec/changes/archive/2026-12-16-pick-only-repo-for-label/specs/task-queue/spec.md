## MODIFIED Requirements

### Requirement: Repos the picker offers
The repo list SHALL be sorted by name (then machine), filterable by label (the filter is remembered; changing it clears the pick, except that a filter leaving exactly one repo picks that repo), offer "No repository" (`no-repo-tasks`), and leave out repos that have no path on this computer yet (`cloud-sync`) and local repos whose path cannot be one on this computer. A repo whose folder cannot be reached right now SHALL still be offered (see Composer warning for an unreachable repo).

#### Scenario: The last picked repo is remembered
- **WHEN** the Queue page opens again
- **THEN** the repo picked last is selected, or the first listed repo when that one is gone

#### Scenario: A label with one repo picks it
- **GIVEN** the label "next-rivalry" is on exactly one repo
- **WHEN** you choose the "next-rivalry" filter in the picker
- **THEN** that repo is picked and the list stays open

#### Scenario: A label with several repos clears the pick
- **GIVEN** the label "personal" is on three repos
- **WHEN** you choose the "personal" filter in the picker
- **THEN** no repo is picked and only those three repos are listed

#### Scenario: An unreachable repo
- **WHEN** a repo's folder is gone or its SSH host is down
- **THEN** it is still offered in the picker

#### Scenario: A repo without its path on this computer
- **WHEN** a repo's path is missing on this computer
- **THEN** it is not offered in the picker until its path is set
