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
The system SHALL keep the last known lease holder in `cloud.json`. While the lease cannot be read (offline, or at startup before connecting), a locked machine SHALL stay locked, and a machine last known as active SHALL stay usable for changes but start nothing new, as described in "Work waits for a confirmed lease". A machine with a saved login SHALL know whether it starts locked before the queue starts anything.

#### Scenario: Restart offline after another machine took over
- **WHEN** the Mac, last known as locked by the PC, restarts while Firebase is unreachable
- **THEN** it starts locked and its queue starts nothing

#### Scenario: Restart offline as the active machine
- **WHEN** the Mac, last known as the active machine, restarts while Firebase is unreachable
- **THEN** editing a pending task succeeds, and no pending task starts until the lease has been read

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

### Requirement: Work waits for a confirmed lease
While signed in, a machine SHALL start no queued task, reply or fallback and SHALL NOT poll GitHub issues until it has read the lease from the server since it started and since the computer last woke from sleep. Each waiting task SHALL show the note "Checking which computer is active…". A connection error (not offline), or about a minute without reaching Firebase, SHALL end the wait, and the last known state then counts.

#### Scenario: Mac wakes after the PC took over
- **WHEN** the Mac slept as the active machine, the PC took over meanwhile, and the Mac wakes with an issue poll due and a pending task
- **THEN** the Mac imports no issue and starts no task before it has read the lease
- **AND** once read, it is locked and still starts nothing

#### Scenario: Firebase never reachable
- **WHEN** the Mac, last known as the active machine, starts with a saved login and Firebase can't be reached for a minute
- **THEN** its queue then runs as the last known state says

#### Scenario: Mac wakes still active
- **WHEN** the Mac wakes and the lease, once read, still names the Mac
- **THEN** its pending tasks start and issue polling resumes

### Requirement: Reconnect on wake
When the computer wakes from sleep, the system SHALL treat the lease as not confirmed and reconnect to Firebase at once instead of waiting for Firestore to notice the dropped connection.

#### Scenario: Stale connection after sleep
- **WHEN** the Mac wakes and its Firestore connection died while it slept
- **THEN** the app reconnects right away, and the lease counts as confirmed only after the server's copy is read

### Requirement: Queue writes counted per machine
While signed in, every write of the shared queue by a machine SHALL raise that machine's own write count, kept in `queue.json` under `writes.<machineId>`, to one more than the highest count this machine has seen for itself (in the file or reported). Signed out, no count SHALL be written.

#### Scenario: Count raised on each write
- **WHEN** the signed-in Mac queues a task and then edits it
- **THEN** `queue.json`'s `writes` holds the Mac's count raised by two

#### Scenario: Signed out
- **WHEN** a signed-out machine queues a task
- **THEN** `queue.json` gets no `writes` field

### Requirement: Queue write count reported
A signed-in machine SHALL report its latest queue write count as `queueWrites` in its `machines/{machineId}` document a few seconds after it wrote the queue (several writes in a row report once) and at once when it gets locked. It SHALL NOT report on a timer while idle or when the count has not changed.

#### Scenario: Several writes, one report
- **WHEN** the signed-in Mac writes the queue three times within a second
- **THEN** its machine document gets the final count in one write a few seconds later

### Requirement: Waiting for the queue to catch up
When a machine becomes the active one (Take over here won, signing in, or connecting while it holds the lease) and a machine with a count in this folder's `queue.json` reported a higher `queueWrites`, it SHALL wait for the queue to catch up: nothing new starts and changes are refused as in "Changes refused with 423 while locked", with the error "Waiting for <name>'s latest queue changes to reach this data folder." A machine with no count there (its own data folder) SHALL never cause a wait.

#### Scenario: Cloud drive has not delivered the PC's queue yet
- **WHEN** the PC wrote and reported 300 queue changes, the Mac's folder holds none of them, and the user clicks Take over here on the Mac
- **THEN** the Mac becomes the active machine but no pending task starts and `POST /api/tasks` answers 423

#### Scenario: Computer with its own data folder
- **WHEN** the PC keeps its own data folder (it never wrote the Mac's `queue.json`) and the user takes over on the Mac
- **THEN** the Mac does not wait

#### Scenario: Normal hand-over
- **WHEN** the PC's last queue change has already reached the Mac's folder and the user takes over on the Mac
- **THEN** the Mac does not wait

### Requirement: Catch-up wait ends
The wait SHALL end as soon as this folder's `queue.json` holds at least every count that was reported (noticed through the folder watch, the queue re-checks or a read), or when the user chooses Use this copy anyway (`POST /api/cloud/use-local-queue`). Signing out or getting locked SHALL end it too.

#### Scenario: PC's queue arrives
- **WHEN** the Mac waits for the PC's queue and the PC's `queue.json` then reaches the Mac's folder
- **THEN** the wait ends without a click and the pending tasks start

#### Scenario: Use this copy anyway
- **WHEN** the Mac waits for the PC's queue and the user clicks Use this copy anyway
- **THEN** the wait ends and the Mac works on the folder's queue as it is

### Requirement: Catch-up checked only on becoming active
The comparison SHALL run only at the moment a machine becomes the active one. Once that machine is not waiting, later reports from other machines SHALL NOT start a wait until it becomes the active one again.

#### Scenario: Other computer writes after the take over
- **WHEN** the Mac took over without waiting and a task still running on the PC later finishes and writes the queue
- **THEN** the Mac does not start waiting

### Requirement: Catch-up screen
While waiting for the queue to catch up, every page SHALL be covered by a full-window overlay that cannot be dismissed (as in "Lock overlay"), titled "Waiting for <your PC / name>'s queue". It SHALL say that the queue changes made there have not reached this data folder yet and that its cloud drive (for example Google Drive) has to finish uploading them. It SHALL offer Use this copy anyway, warning that changes not yet arrived may then be lost.

#### Scenario: Shown after a take over
- **WHEN** the Mac starts waiting for the PC's queue
- **THEN** the overlay "Waiting for your PC's queue" is shown with Use this copy anyway
