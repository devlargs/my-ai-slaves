## MODIFIED Requirements

### Requirement: Offline keeps the last known state
The system SHALL keep the last known lease holder in `cloud.json`. While the lease cannot be read (offline, or at startup before connecting), a locked machine SHALL stay locked, and a machine last known as active SHALL stay usable for changes but start nothing new, as described in "Work waits for a confirmed lease". A machine with a saved login SHALL know whether it starts locked before the queue starts anything.

#### Scenario: Restart offline after another machine took over
- **WHEN** the Mac, last known as locked by the PC, restarts while Firebase is unreachable
- **THEN** it starts locked and its queue starts nothing

#### Scenario: Restart offline as the active machine
- **WHEN** the Mac, last known as the active machine, restarts while Firebase is unreachable
- **THEN** editing a pending task succeeds, and no pending task starts until the lease has been read

## ADDED Requirements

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
