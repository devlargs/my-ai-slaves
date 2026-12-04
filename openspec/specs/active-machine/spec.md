# active-machine Specification

## Purpose

When the user is signed in to cloud sync on several computers, makes exactly one of them the active machine that may
change anything or start work, and lets the user move that role with Take over here.

## Requirements

### Requirement: One lease document
The active machine SHALL be recorded in one Firestore document, `users/{uid}/presence/active`, holding the holder's `machineId`, `machineName` (hostname plus kind, e.g. "LARGS-PC (PC)"), `platform`, `since`, `runningTasks` and `updatedAt`, with `since` and `updatedAt` set from Firestore's server clock, never a machine's. A signed-in machine SHALL be locked exactly when another machine holds the lease.

#### Scenario: Lease after signing in
- **WHEN** the PC named LARGS-PC signs in
- **THEN** `presence/active` holds the PC's machine id, `machineName: "LARGS-PC (PC)"`, `platform: "win32"`, `runningTasks: 0` and server-set `since` / `updatedAt`

### Requirement: Signing in takes the lease
The machine the user signs in on SHALL become the active one, whoever held the lease, and SHALL never be locked while that claim waits to be sent. A signed-in machine that finds no lease at all SHALL take it if it is still free.

#### Scenario: Second machine signs in
- **WHEN** the Mac is active and the user signs in on the PC
- **THEN** the PC becomes the active machine and the Mac is locked

### Requirement: Take over here
Take over here (`POST /api/cloud/take-over`) SHALL claim the lease in a Firestore transaction that succeeds only if the machine seen as the holder when it was clicked still holds it, so of two machines clicking at once exactly one wins. The loser SHALL get 409 "<name> took over first. Take over again to use this one." and stay locked. Signed out, it SHALL answer 409 "Sign in first."; on a machine that isn't locked it SHALL change nothing.

#### Scenario: Take over from the PC
- **WHEN** the PC is active and the user clicks Take over here on the Mac
- **THEN** the Mac becomes active and the PC is locked within a second or two

#### Scenario: Two clicks at once
- **WHEN** the Mac and the PC are both locked by a third machine and both click Take over here at the same moment
- **THEN** one request answers 200 and the other 409, and only the winner is active

### Requirement: Lease watched, never polled
The system SHALL learn of lease changes only through the cloud sync listener: no heartbeat, no polling, and no timer while
signed in and idle. It SHALL write the lease only on sign-in, when it connects and finds no lease at all (see "Signing in
takes the lease"), on Take over here, and when this machine's number of running tasks changes while it holds the lease.

#### Scenario: Idle while signed in
- **WHEN** two machines are signed in and nothing changes
- **THEN** neither machine has a timer running and no lease write is made

### Requirement: The lease never expires
The lease SHALL have no expiry: a machine that is switched off or offline while active SHALL keep the others locked until one
of them clicks Take over here.

#### Scenario: Active machine switched off
- **WHEN** the PC is active and is shut down, and the Mac is opened a day later
- **THEN** the Mac is still locked by the PC until the user clicks Take over here

### Requirement: Running task count written only on change
Each signed-in machine SHALL write its number of running tasks to its `machines/{machineId}` document (and to the lease, while it holds it) only when that number changes, and once when it connects.

#### Scenario: Repeated notifications with no change
- **WHEN** two tasks are running and the running set is reported five more times with no change
- **THEN** the machine's running task count was written three times (0, 1, 2) and no more

### Requirement: Changes refused with 423 while locked
While locked, the server SHALL refuse every request under `/api/` that is not GET, HEAD or OPTIONS with status 423 and `{ error, locked: true }`, the error naming the active machine ("My AI Slaves is active on <name>. Take over here to use this one."), except `/api/cloud/*` and `POST /api/prompt/preview`. The check SHALL be one rule for every route, so a percent-encoded path is refused the same way.

#### Scenario: Saving settings while locked
- **WHEN** the Mac is locked and the page sends `PUT /api/settings`
- **THEN** the server answers 423 with `locked: true` and the settings file is unchanged

#### Scenario: Encoded path
- **WHEN** a locked machine receives `PATCH /%61pi/repos/app`
- **THEN** it answers 423

#### Scenario: Reads and the way out still work
- **WHEN** the Mac is locked
- **THEN** `GET /api/tasks`, `GET /api/history`, `POST /api/prompt/preview`, `POST /api/cloud/sync`, `/take-over` and `/sign-out` still succeed

### Requirement: Running tasks finish, nothing new starts
While locked, tasks already running SHALL finish, and nothing new SHALL start: no queued task, no reply, no fallback to another subscription. Each waiting task SHALL show a note naming the active machine. After Take over here, everything that waited SHALL run.

#### Scenario: Fallback while locked
- **WHEN** a task running on the Mac hits a usage limit after the Mac got locked
- **THEN** the task goes back to pending with a note "… active on LARGS-PC (PC) …" and does not start on the next subscription
- **AND** after Take over here on the Mac it runs on the next subscription

### Requirement: Issue polling paused while locked
While locked, the system SHALL NOT poll GitHub issues; polling SHALL resume when this machine becomes active again.

#### Scenario: Polling due while locked
- **WHEN** issue polling is on and due while the Mac is locked
- **THEN** no issue list is requested until the Mac takes over

### Requirement: Locked machine pulls but holds its own edits
A locked machine SHALL keep pulling synced changes, so it is up to date when it takes over, and SHALL NOT upload edits made after it got locked; edits made here before the lock (for example offline while this machine was active) SHALL still sync newest-wins. Becoming active again SHALL upload anything held back.

#### Scenario: Offline edit, then locked on reconnect
- **WHEN** the PC, active and offline, changes the base prompt, the Mac takes over meanwhile, and the PC comes back online
- **THEN** the PC becomes locked
- **AND** its base prompt edit still reaches the cloud and the Mac

### Requirement: Offline keeps the last known state
The system SHALL keep the last known lease holder in `cloud.json`. While the lease cannot be read (offline, or at startup before connecting), an active machine SHALL stay usable and a locked one SHALL stay locked. A machine with a saved login SHALL know whether it starts locked before the queue starts anything.

#### Scenario: Restart offline after another machine took over
- **WHEN** the Mac, last known as locked by the PC, restarts while Firebase is unreachable
- **THEN** it starts locked and its queue starts nothing

### Requirement: Take over while offline waits
A Take over here clicked while Firebase is unreachable SHALL be kept and sent once Firebase is back; the status SHALL say it is pending and offline, the overlay SHALL show "Waiting for Firebase…", and the machine SHALL stay locked until it wins. Clicking it SHALL reconnect at once instead of waiting out Firestore's reconnect backoff.

#### Scenario: Offline take over
- **WHEN** the locked Mac is offline and the user clicks Take over here
- **THEN** the request succeeds, the cloud status says the take over is pending and Firebase offline, and changes still get 423
- **AND** when the Mac is back online it becomes active and the PC is locked

### Requirement: Signed out never locks
Signed out (no config, or nobody signed in), the system SHALL NOT read the lease, SHALL NOT be locked and SHALL NOT answer 423; the cloud status SHALL have no `lock` field. Signing out of a locked machine SHALL unlock it at once and SHALL NOT release or change the lease.

#### Scenario: Signing out of a locked machine
- **WHEN** the locked Mac signs out
- **THEN** its next `PATCH /api/repos/app` succeeds
- **AND** the lease still names the PC, which stays active

### Requirement: Lock overlay
While locked, every page SHALL be covered by a full-window overlay that cannot be dismissed (no Escape, no outside click), titled "My AI Slaves is active on <your PC / name>", saying since when and that changes made there sync here, with Take over here and Sign out. The pages SHALL stay mounted under it, so unsaved form edits survive a take over.

#### Scenario: Unsaved edit survives
- **WHEN** the user had typed into a form on the Mac, the Mac got locked, and the user clicks Take over here
- **THEN** the form still holds the typed text

### Requirement: Running tasks shown read-only
The overlay SHALL list up to five of this machine's tasks still running ("and N more") with a note that they will finish, leaving out tasks of hidden repos, and offer to watch them read-only: a bar on top of the pages instead of the overlay, with Back and Take over here, while changes are still refused.

#### Scenario: Watching a running task
- **WHEN** the locked Mac has one running task and the user clicks "Watch it (read-only)"
- **THEN** the task opens in the queue under a "Read-only: My AI Slaves is active on …" bar

### Requirement: Warning when taking over from a busy machine
When the active machine has running tasks, the first click on Take over here SHALL ask for confirmation, saying how many tasks are still running there and that they will finish there.

#### Scenario: Active machine is running two tasks
- **WHEN** the PC is active with two running tasks and the user clicks Take over here on the Mac
- **THEN** the overlay says "2 tasks are still running on your PC. They'll finish there." and takes over only on a second click

### Requirement: One silent notification when locked in the background
When this machine gets locked while no window of the app is the active one, the system SHALL send one silent system notification ("My AI Slaves is now active on <your PC / name>", "Changes made there sync here.") and SHALL NOT repeat it; the desktop app shows it only while its window isn't focused, and clicking it brings the window forward. Starting already locked SHALL send none.

#### Scenario: Locked in the background
- **WHEN** the Mac's window is not active and the user signs in on the PC
- **THEN** the Mac shows exactly one notification "My AI Slaves is now active on your PC"

### Requirement: Machine list
While signed in, the Cloud sync card SHALL list the machines seen (name as hostname plus kind, e.g. "LARGS-PC (PC)"), marking this one and the active one, with each one's running task count and last seen time, this one first. A computer that got a new id SHALL be listed once: its older entries with the same name and platform, not active and running nothing, SHALL be hidden and retired (tombstoned) when it next checks in.

#### Scenario: Computer with an old id
- **WHEN** the cloud has `machines/old-pc-id` named "LARGS-PC (PC)" and the same PC signs in with a new id
- **THEN** the list shows "LARGS-PC (PC)" once and `machines/old-pc-id` becomes a tombstone
