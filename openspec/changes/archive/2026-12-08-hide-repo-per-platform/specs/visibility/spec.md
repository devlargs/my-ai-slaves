## ADDED Requirements

### Requirement: Repo hidden on one kind of computer
The system SHALL keep, per repo, the platforms (`mac`, `windows`) it is hidden on, shared by every computer that opens the data folder. On a computer of a listed platform the repo SHALL count as hidden for every rule of this capability; on another platform it SHALL be shown unless its hidden flag is set. Like the hidden flag, it changes nothing else.

#### Scenario: Hidden on Windows only
- **WHEN** repo `flag-rumble` is hidden on `windows`
- **THEN** a PC's repo list, queue and History leave it and its tasks out, and its pending tasks wait there
- **AND** a Mac opening the same data folder lists it and runs its tasks as before

#### Scenario: Path notice leaves it out
- **WHEN** a repo that needs its path on a PC is hidden on `windows`
- **THEN** the PC's "repos need their path" count does not include it

### Requirement: Hide on this computer from the path notice
The Repos page's notice for a repo that isn't on this computer yet SHALL offer "Hide on this PC" (on Windows) or "Hide on this Mac" (on macOS), which hides the repo on this computer's platform only.

#### Scenario: Hide from the notice
- **WHEN** the PC shows "flag-rumble isn't on this PC yet" and the user clicks "Hide on this PC"
- **THEN** `flag-rumble` is hidden on `windows` and leaves the PC's Repos page, and the Mac still shows it

## MODIFIED Requirements

### Requirement: Security accordion lists every repo and subscription
The Settings page SHALL have a Security section, collapsed on every visit, that lists every repo and every subscription (hidden ones included) with a checkbox each; unticking hides it and ticking shows it. Each repo row SHALL also have "Hide on Mac" and "Hide on Windows" toggles that hide or show it on that platform only. The lists SHALL be fetched only once the section is opened. Hidden items, and repos hidden on this computer's platform, SHALL be drawn struck through.

#### Scenario: Collapsed on open
- **WHEN** the user opens the Settings page
- **THEN** the Security section shows only its title and no repo or subscription name is requested or drawn

#### Scenario: Untick to hide
- **WHEN** the user opens Security and unticks a repo
- **THEN** the app sends `PUT /api/visibility` with `hidden: true` for it and the row is drawn struck through
- **AND** the page forgets cached lists so the hidden repo does not flash on the next page visit

#### Scenario: Hide on the other platform
- **WHEN** the user, on a Mac, turns on "Hide on Windows" for a repo
- **THEN** the app sends `PUT /api/visibility` with `platform: "windows"` and `hidden: true`, and the row stays shown on the Mac

### Requirement: Visibility endpoint is the only listing of hidden items
`GET /api/visibility` SHALL be the only response that lists hidden repos and subscriptions (id, name or provider, host, hidden, and for a repo the platforms it is hidden on). `PUT /api/visibility` SHALL take `{kind: "repo" | "account", id, hidden}`, with an optional `platform` (`mac` or `windows`, repos only) that hides or shows the repo on that platform only; it SHALL return the updated listing, republish the queue and accounts, and re-run the scheduler.

#### Scenario: Showing a repo runs its waiting tasks
- **WHEN** a hidden repo with pending tasks is shown again through `PUT /api/visibility`
- **THEN** the scheduler runs and its pending tasks may start

#### Scenario: Platform for a subscription refused
- **WHEN** the client sends `PUT /api/visibility` with `kind: "account"` and a `platform`
- **THEN** the response is 400 and nothing changes
