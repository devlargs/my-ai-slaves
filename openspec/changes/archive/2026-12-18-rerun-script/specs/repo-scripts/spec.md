## MODIFIED Requirements

### Requirement: Running Scripts page
The Running Scripts page SHALL list every script running now across shown repos, oldest first, each with its command line, repo name, SSH host, start time, its ports, a Repo link to that repo's card, a Re-run button, a Stop button and its live output on expanding the row; with none it SHALL say "No scripts are running." and point to the Repos page. Scripts of hidden repos SHALL NOT be listed (see visibility).

#### Scenario: Two scripts running
- **WHEN** `dev` in repo A and `test:watch` in repo B are running
- **THEN** both are listed with Re-run and Stop buttons and a Repo link to `#/repos?repo=<id>`

#### Scenario: Stop from the page
- **WHEN** the user clicks Stop on a row
- **THEN** that script is stopped and its row disappears

## ADDED Requirements

### Requirement: Re-run a running script
Re-run on the Running Scripts page SHALL stop the script as Stop does and, once its run has ended, start the same script in the same repo again (see "Run a script"). While it does, that row's Re-run and Stop SHALL be disabled.

#### Scenario: Re-run from the page
- **WHEN** the user clicks Re-run on the `npm run web` row
- **THEN** the script is stopped, `npm run web` starts again in the same repo, and the row shows the new run's start time
