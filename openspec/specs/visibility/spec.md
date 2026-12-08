# visibility Specification

## Purpose

Lets the user hide repos and subscriptions (for example while sharing a screen) so the app shows and names them nowhere,
while keeping them on disk, logged in and untouched.

## Requirements

### Requirement: Hidden flag on repos and subscriptions
The system SHALL keep a `hidden` flag per repo and per subscription, set from Settings → Security. Hiding or showing SHALL change only that flag: nothing is deleted, no login is logged out, and no task, prompt or file of the hidden item is changed.

#### Scenario: Hiding keeps everything on disk
- **WHEN** the user hides a repo that has a task waiting for review
- **THEN** the task stays in the queue file with status `needs-review`
- **AND** showing the repo again shows the task as before

#### Scenario: Hiding a subscription keeps its login
- **WHEN** the user hides a logged-in subscription
- **THEN** its CLI login is left as it is and it is still logged in when shown again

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

### Requirement: Hidden items are left out of every response
The system SHALL leave hidden repos and subscriptions out of every list it serves: repo lists, account lists, account chains, the queue, history, usage records, running scripts and the SSH host list. A task whose main repo or any other repo of a cross-repo task is hidden SHALL be left out entirely, of the queue, History and usage alike.

#### Scenario: Queue without a hidden repo's tasks
- **WHEN** one of two repos is hidden and each has a task
- **THEN** `GET /api/tasks` returns only the other repo's task

#### Scenario: Chain without hidden subscriptions
- **WHEN** a repo's chain is `["work", "spare"]` and `work` is hidden
- **THEN** the repo as served has the chain `["spare"]`

#### Scenario: Usage leaves hidden runs out
- **WHEN** the Stats page asks for usage records
- **THEN** runs on a hidden subscription, or of a task with a hidden main or other repo, are not included

#### Scenario: Ended cross-repo task with a hidden other repo
- **WHEN** a finished task ran in `app` with `lib` as its other repo, and `lib` is hidden
- **THEN** `GET /api/history` does not list the task, and its runs are left out of usage

### Requirement: Per-repo routes answer 404 for a hidden repo
Every `/api/repos/:id` and `/api/repos/:id/*` route SHALL answer 404 for a hidden repo, as for a repo that does not exist. The prompt preview and task creation SHALL also answer 404 when a hidden repo is the main repo or one of the other repos.

#### Scenario: Graph of a hidden repo
- **WHEN** the client calls `GET /api/repos/<hidden>/graph`
- **THEN** the response is 404

#### Scenario: Queueing on a hidden repo
- **WHEN** the client posts a task whose `extraRepos` includes a hidden repo
- **THEN** the response is 404 and nothing is added to the queue

### Requirement: Per-task routes answer 404 for a hidden repo's task
Every `/api/tasks/:id/*` route (history, diff, cancel, retry, restore, reply, finish, discard and the rest) SHALL answer 404 for a task on a hidden repo, including an ended task whose activity names a hidden repo.

#### Scenario: Reply to a hidden task
- **WHEN** the client posts `/api/tasks/<id>/reply` for a task on a hidden repo
- **THEN** the response is 404 and the task is unchanged

### Requirement: Per-account and per-login routes answer 404 for a hidden subscription
Every `/api/accounts/:id` and `/api/accounts/:id/*` route, and every `/api/logins/:id*` route of a login that belongs to a hidden subscription, SHALL answer 404 without mentioning that it is hidden.

#### Scenario: Login session of a hidden subscription
- **WHEN** a login is in progress for a subscription and the subscription is hidden
- **THEN** `GET /api/logins/<loginId>` answers 404
- **AND** the error text does not contain "hidden"

### Requirement: Taken names do not reveal hidden items
A refusal caused by a hidden item SHALL be worded so it does not reveal that the item exists. Creating a subscription with a hidden one's name SHALL be refused with the same words as for a shown one; registering a hidden repo's folder again, or setting another repo's path to it, SHALL be refused without naming the repo.

#### Scenario: Same words for a taken name
- **WHEN** the client creates subscriptions named like a hidden one and like a shown one
- **THEN** both answer 409 with identical error text apart from the name

#### Scenario: Registering a hidden repo's folder
- **WHEN** the client registers the folder of a hidden repo
- **THEN** the response is 409 "That folder is already registered." and does not contain the repo's id

#### Scenario: Setting a path to a hidden repo's folder
- **WHEN** the client sets repo `other`'s path on this computer to the folder of a hidden repo
- **THEN** the response is 409 and its text names no repo

### Requirement: A hidden subscription is named nowhere
The system SHALL leave a hidden subscription's id out of every shown task and its activity (the account a task runs on, its picked account, the account a session belongs to, the account an activity entry names) and SHALL write it as "a hidden subscription" in activity text.

#### Scenario: Activity of a task run on a hidden subscription
- **WHEN** a task ran on subscription `work` and `work` is hidden
- **THEN** the task's history names no account for that run and its text says "a hidden subscription"
- **AND** neither the task nor its history contains the word `work`

### Requirement: Chains skip hidden subscriptions
Every account chain SHALL skip a hidden subscription when picking an account for a run or a fallback, as if it were not in the chain. A task's explicit account override SHALL NOT be a hidden subscription.

#### Scenario: Fallback past a hidden subscription
- **WHEN** a repo's chain is `["work", "spare"]` and `work` is hidden
- **THEN** its tasks run on `spare`

### Requirement: A hidden repo's queued tasks wait
The scheduler SHALL NOT start a pending task whose main repo or any other repo is hidden; the task SHALL wait until the repo is shown again. A task already running when its repo is hidden SHALL finish as usual without its status changes or notifications reaching the page.

#### Scenario: Pending task on a hidden repo
- **WHEN** a task is pending on a hidden repo
- **THEN** it does not start and waits with the note "Waiting until <repo> is shown again (Settings → Security)."

#### Scenario: Run ends after hiding
- **WHEN** a task's repo is hidden while it runs and the run fails
- **THEN** the task ends as usual and no "Task failed" notification is sent

### Requirement: Edits keep hidden items in place
Editing a repo's chain, reordering subscriptions or reordering the queue from the page SHALL keep every hidden subscription or hidden repo's task in the place it already held; only the items the page listed move.

#### Scenario: Chain edit with a hidden member
- **WHEN** a stored chain is `["a", "hidden", "b"]` and the page saves `["b", "a"]`
- **THEN** the stored chain becomes `["b", "hidden", "a"]`

### Requirement: Live views refuse and close hidden items
The live connection SHALL refuse to follow a hidden repo's task (its live or raw output), a hidden repo's scripts or a hidden repo's commit graph changes, sending nothing and starting no watch of the repo. When a repo or subscription is hidden (from Settings or a synced change), views already open on a now-hidden task, repo's scripts or repo's graph SHALL be told they closed, the repo's watch SHALL stop, and they SHALL receive nothing more of it.

#### Scenario: Open task view when its repo is hidden
- **WHEN** a client is subscribed to a task's live output and the task's repo is hidden
- **THEN** the client is told the task's view closed
- **AND** no further output of that task is sent to it

#### Scenario: Subscribing to a hidden task
- **WHEN** a client asks to follow the live output of a task on a hidden repo
- **THEN** no replay or output is sent

#### Scenario: Open commit graph when its repo is hidden
- **WHEN** a client follows repo `app`'s graph changes and `app` is hidden
- **THEN** the client is told the repo's view closed, the app stops watching `app`'s git folder, and no further change of `app` is sent to it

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
