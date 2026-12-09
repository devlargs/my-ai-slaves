## MODIFIED Requirements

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

## ADDED Requirements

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
