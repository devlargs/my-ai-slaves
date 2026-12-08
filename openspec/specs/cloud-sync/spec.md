# cloud-sync Specification

## Purpose

Optionally keeps the user's settings, repos, subscriptions and prompts the same on every computer through the user's
own Firebase project, while logins, repo paths and local-only state stay on each computer and a signed-out app behaves
exactly as if sync did not exist.

## Requirements

### Requirement: Own Firebase project, free plan only
Cloud sync SHALL use only Firebase Authentication (email + password) and Cloud Firestore of the user's own Firebase project, nothing that needs a paid plan (no Cloud Functions, no Storage). The repo's `firestore.rules` SHALL let each signed-in user read and write only `users/{their uid}/**` and deny everything else.

#### Scenario: Rules deny another user's tree
- **WHEN** a signed-in user with uid `a` reads `users/b/settings/general`
- **THEN** Firestore refuses the read under the repo's rules

#### Scenario: Rules not deployed
- **WHEN** Firestore refuses access with `permission-denied`
- **THEN** the Cloud sync card shows "Firestore refused access. Deploy the repo's firestore.rules to your Firebase project."

### Requirement: Firebase config from Settings or environment
The Firebase web config (`apiKey`, `authDomain`, `projectId`, `appId`) SHALL come from the `SLAVES_FIREBASE_API_KEY`, `SLAVES_FIREBASE_AUTH_DOMAIN`, `SLAVES_FIREBASE_PROJECT_ID` and `SLAVES_FIREBASE_APP_ID` environment variables when all are set, else from the config saved in `cloud.json` through the Cloud sync card (Save config, `PUT /api/cloud/config`). Saving a config SHALL be refused with 409 while the env config is in use or while signed in.

#### Scenario: Config from env
- **WHEN** the four `SLAVES_FIREBASE_*` variables are set
- **THEN** the card says the config is set by the environment variables and `PUT /api/cloud/config` answers 409

#### Scenario: Change config while signed in
- **WHEN** the user is signed in and saves a different config
- **THEN** the request is refused with 409 "Sign out before changing the Firebase config."

### Requirement: Browser never talks to Firebase
The page SHALL NOT contact Firebase or load its SDK. Every Firebase request SHALL be made by the app's local server; the page SHALL only call `GET /api/cloud/status`, `PUT /api/cloud/config`, `POST /api/cloud/sign-in`, `/sign-out`, `/choice`, `/sync` and `/take-over`, and receive status changes over the app's live connection.

#### Scenario: Signing in from the page
- **WHEN** the user clicks Sign in on the Account page
- **THEN** the browser sends one request to `/api/cloud/sign-in` on the local server and no request to any Firebase host

### Requirement: Password never stored
The password SHALL be sent from the page to the local server once and passed to Firebase Auth; it SHALL never be saved or logged, and the page SHALL clear it after a successful sign-in. Only Firebase's own login (refresh token) SHALL be kept, in `cloud-session.json`, saved under keys that stay the same across restarts and updates (a login an older build saved under a per-app key is still found and moved over).

#### Scenario: Restart keeps the login
- **WHEN** the user signed in, then quits and restarts the app
- **THEN** the app signs in again from `cloud-session.json` without asking for the password

### Requirement: Sign in and create account
The Cloud sync card SHALL offer Sign in and Create account (email and a password of at least 6 characters) once a config is set. A failed sign-in SHALL answer 400 with a plain message (wrong email or password, email already in use, weak password, Email/Password sign-in turned off, invalid API key, no network…), stay signed out and leave no `cloud-session.json`. Signing in while already signed in SHALL answer 409, and with no config 400.

#### Scenario: Wrong password
- **WHEN** the user signs in with a wrong password
- **THEN** the response is 400 "Wrong email or password."
- **AND** no `cloud-session.json` exists afterwards

### Requirement: Document layout
Synced data SHALL be stored under `users/{uid}/` as one document per item: `settings/general`, `settings/committers`, `labels/colors`, `accounts/{id}`, `repos/{id}`, `repoPrompts/{repoId}`, `prompts/library`, plus `machines/{machineId}` (each machine's name, platform, last seen time and running task count) and `presence/active` (see active-machine). Every document SHALL carry `updatedAt` and `updatedBy` (the writing machine's id).

#### Scenario: Repo uploaded
- **WHEN** a signed-in machine adds repo `app`
- **THEN** the cloud gets `users/{uid}/repos/app` and `users/{uid}/repoPrompts/app`, each with `updatedAt` and `updatedBy` set to this machine's id

### Requirement: Deletions are tombstones
Deleting a synced item SHALL write its document as a tombstone (`deleted: true` with `updatedAt` / `updatedBy`) rather than removing it, so a machine that was offline learns of the deletion.

#### Scenario: Repo deleted
- **WHEN** a signed-in machine removes repo `app`
- **THEN** `repos/app` in the cloud becomes `{ deleted: true, updatedAt, updatedBy }`
- **AND** the other machines remove `app` when they next sync

### Requirement: Last write wins per document
For each document the system SHALL compare this machine's copy, the cloud's and the last copy both agreed on: when only one side changed, that side SHALL win; when both changed, the newer edit SHALL win (an edit's time is when it was made here, or the item's own timestamp if never synced) and a tie SHALL go to the cloud. Different documents changed on different machines SHALL both survive.

#### Scenario: Two machines edit different repos
- **WHEN** the Mac renames repo `a` and the PC renames repo `b` at the same time
- **THEN** both renames end up on both machines

#### Scenario: Two machines edit the same repo
- **WHEN** the Mac edits repo `a`'s labels at 10:00 and the PC edits them at 10:05
- **THEN** both machines end with the PC's labels

### Requirement: Per-machine maps merged
A local repo's `paths` and each CLI's `binaries` in `settings/general` SHALL be maps keyed by machine id, uploaded with a merge so a machine writes only its own key and never overwrites or erases another machine's key. A repo with no path on this machine SHALL upload no path of its own. Another machine changing only its own key SHALL NOT count as a change here.

#### Scenario: Path set on the PC
- **WHEN** the Mac's path for `app` is in the cloud and the PC sets its own path
- **THEN** `repos/app.paths` holds both machines' paths

#### Scenario: Edit on a machine without the path
- **WHEN** a machine whose `app` needs its path renames `app`
- **THEN** the other machines' paths in `repos/app` are kept

### Requirement: Label colours replaced as one map
The `labels/colors` document SHALL be replaced on upload (not merged), so a label set back to gray on one machine loses its colour on every machine.

#### Scenario: Label set back to gray
- **WHEN** the Mac sets label `company` from red back to gray
- **THEN** the PC shows `company` gray after it syncs

### Requirement: Settings and subscriptions that sync
The system SHALL sync General settings (base prompt, parallel tasks, limit cooldown, commit avatars, issue polling and its interval, each CLI's model and permission mode, Cursor's limit patterns, each machine's own CLI command), committers and the default committer, label colours, and each subscription's id, label, CLI, SSH host, command, hidden flag and order.

#### Scenario: Base prompt edit
- **WHEN** the user changes the global base prompt on the Mac while both machines are signed in
- **THEN** the PC uses the new base prompt after the next sync

### Requirement: Repos and prompts that sync
The system SHALL sync each repo's name, SSH host, path(s), base branch, account chain, committer, labels, hidden flag, the platforms it is hidden on and GitHub issue settings (mode, label, template, close on finish), the Prompts library (text and screenshot references) and each repo's prompts. A pulled repo that does not say which platforms it is hidden on (sent by an older build) SHALL keep the local ones.

#### Scenario: Prompt library edit
- **WHEN** the user edits a saved prompt on the Mac while both machines are signed in
- **THEN** the PC's Prompts page shows the edit after the next sync

#### Scenario: Hidden on Windows from the Mac
- **WHEN** the Mac hides repo `app` on `windows` while both machines are signed in
- **THEN** after the next sync the PC leaves `app` out and the Mac still shows it

### Requirement: What never syncs
The system SHALL NOT upload: Desktop app settings, the queue, history, activity, attachment files (prompts keep only their references), `cli-config/`, Data recoveries, `github-issues.json`, a repo's issue-import `since`, subscriptions' status, limits and config folders, usage limits, SSH host mappings, or any token.

#### Scenario: Queue stays local
- **WHEN** a signed-in machine queues a task and finishes another
- **THEN** no document under `users/{uid}/` contains a task, activity entry or attachment content

#### Scenario: Screenshot reference only
- **WHEN** a saved prompt with a screenshot is uploaded
- **THEN** the cloud holds the screenshot's reference and not the file

### Requirement: Logins never sync
The system SHALL NOT read, upload or change any CLI login (no `cli-config/` folder, Keychain entry or token). A subscription pulled from the cloud SHALL be created here with its own config folder and status `logged-out`, then have its login checked on this machine, so it shows Log in until the user logs in here.

#### Scenario: Subscription arrives from the Mac
- **WHEN** the PC pulls subscription `work` that is logged in on the Mac
- **THEN** the PC lists `work` as logged out until it is logged in on the PC

### Requirement: Second Cursor subscription kept blocked
When a pulled local Cursor subscription arrives on a machine that already has a local Cursor subscription, the system SHALL keep it, logged out and blocked (recorded in `cloud.json`), with the reason that only one Cursor account can log in on this computer, and SHALL never check its login. Deleting the other local Cursor subscription here SHALL unblock it and check its login.

#### Scenario: Two Cursor accounts
- **WHEN** the PC has `pc-cursor` and pulls `mac-cursor` (both Cursor, local)
- **THEN** `mac-cursor` is listed logged out with a block reason starting "Only one Cursor account can log in"

### Requirement: Pulled deletion never logs out
A subscription deleted on another machine SHALL be removed here from the list, every chain and every task override without logging out or touching its login. While a task runs on it, the removal SHALL wait and be applied after the run ends.

#### Scenario: Subscription deleted on the Mac
- **WHEN** the Mac deletes subscription `work` and the PC pulls the tombstone
- **THEN** `work` is gone from the PC's list
- **AND** its login folder on the PC is unchanged

### Requirement: Subscription order synced
The system SHALL apply the cloud's subscription order after applying pulled subscriptions; subscriptions the cloud does not list SHALL keep their order after the ones it does.

#### Scenario: Reordered on the Mac
- **WHEN** the Mac moves `personal` above `work`
- **THEN** the PC lists `personal` above `work` after it syncs

### Requirement: Repo paths are per machine
`repos.json` SHALL keep this machine's path for each local repo. A local repo pulled without a usable path for this machine
SHALL be recorded as needing its path (in `cloud.json`, not in `repos.json`), keeping another machine's path only as a hint,
and while signed in be `path-missing`: its tasks wait, it can't be picked in the composer, and the Repos page shows "Set the
path on this Mac/PC" over it (see `repo-management`). An SSH repo SHALL keep one shared path and never need a path.

#### Scenario: Repo pulled without a path
- **WHEN** the PC pulls repo `other` that has only the Mac's path
- **THEN** the PC shows `other` as path not set and a queued task for it waits

#### Scenario: SSH repo
- **WHEN** a repo on SSH host `dev` at `/srv/app` is pulled
- **THEN** it uses `/srv/app` on every machine and does not need a path

### Requirement: Paths from the other kind of computer
While signed in, a local repo whose path cannot be a path on this OS (a Mac's `/Users/…` on a PC, `C:\…` on a Mac) SHALL need its path here, and a pulled path that cannot be one here SHALL count as none.

#### Scenario: Mac path on a PC
- **WHEN** the PC is signed in and a repo's only path is `/Users/me/app`
- **THEN** the repo is path-missing on the PC instead of unreachable

### Requirement: New machine id for another kind of computer
When `cloud.json` was made on the other kind of computer (its machine name is `Mac` on a PC or `PC` on a Mac, as with a data folder shared through a synced drive), the system SHALL give this computer a new machine id when it connects, so it never reads or overwrites the other computer's paths and CLI commands.

#### Scenario: Mac folder opened on a PC
- **WHEN** a PC signs in with a `cloud.json` whose `machineName` is `Mac`
- **THEN** it writes a new random `machineId` and `machineName: "PC"`
- **AND** its repos need their paths set on the PC

### Requirement: Pulled data applied like user edits
Pulled documents SHALL be validated against the app's schemas and applied through the same rules as the user's own edits (settings saved and validated as from the Settings page, repos and subscriptions created or updated as from their pages, prompts replaced as a whole), in an order that creates subscriptions and committers before repos that point at them. A document that cannot be applied SHALL be logged once and retried on later syncs; nothing else SHALL be blocked by it.

#### Scenario: Invalid pulled field
- **WHEN** a pulled `accounts/{id}` document has an id that is not a valid subscription name
- **THEN** that subscription is not created, a warning is logged once, and the other pulled documents are applied

#### Scenario: Same subscription id, different CLI here
- **WHEN** a pulled subscription `work` is Cursor but this machine's `work` is Claude Code (or on another host)
- **THEN** this machine's `work` is left as it is ("a different CLI or machine here; left as it is") and nothing else is blocked

### Requirement: Changes to a busy repo wait
A pulled change to, or deletion of, a repo that is in a running task SHALL wait until that run ends and then be applied. A pulled repo deletion SHALL wait while tasks for the repo are queued, and its repo prompts SHALL be kept here until the repo itself goes.

#### Scenario: Repo renamed during a run
- **WHEN** the Mac renames repo `app` while a task runs in `app` on the PC
- **THEN** the PC keeps the old repo settings until the run ends and applies the rename right after

### Requirement: Hidden items sync as hidden
Hidden repos and subscriptions SHALL sync with their hidden flag and stay hidden on every machine, and SHALL appear in no cloud response (the path-missing count and the lock's running tasks leave them out). See visibility.

#### Scenario: Hidden repo pulled
- **WHEN** the PC pulls a repo hidden on the Mac
- **THEN** the PC's repo list and cloud status do not name it

### Requirement: Changes pushed and pulled without polling
A local save of a synced file SHALL be uploaded about 1.5 seconds later (saves in a row go up together). Other machines'
changes SHALL arrive through a Firestore listener while signed in; the system SHALL NOT poll. Pulled changes SHALL refresh
the open pages and re-check what can run.

#### Scenario: Debounced upload
- **WHEN** the user saves the settings three times within one second
- **THEN** one upload is made about 1.5 seconds after the last save

### Requirement: Hand edits uploaded on the next sync
A hand edit to a synced file SHALL NOT start an upload by itself; it SHALL be found and uploaded by the next sync (the next
save in the app, a pulled change, Sync now or the next start), since every sync compares each local document with the last
copy both sides agreed on.

#### Scenario: Hand edit
- **WHEN** the user edits `settings.json` by hand while signed in, then clicks Sync now
- **THEN** the hand-edited settings are uploaded

### Requirement: Offline edits held back
While Firebase is unreachable, the system SHALL NOT send uploads, SHALL keep the unsent edits with the time they were made (in `cloud.json`), and when back online SHALL compare them newest-wins. An upload that does not finish within 20 seconds SHALL be given up on and the connection closed so it can never land later over a newer edit; the next attempt compares again.

#### Scenario: Newer cloud edit while offline
- **WHEN** the Mac edits a repo offline at 10:00 and the PC edits the same repo at 10:05, then the Mac comes back online
- **THEN** both machines keep the PC's edit

### Requirement: First sign-in outcome
On the first sign-in of a Firebase user on this machine, an empty cloud SHALL get this machine's settings uploaded, and a machine with nothing of its own (no subscriptions, repos, prompts, committers, base prompt or label colours) SHALL take the cloud's. Otherwise the user SHALL be asked, in a dialog, to Use cloud settings, Upload this Mac's/PC's settings, or Merge (newest wins per item).

#### Scenario: Both sides have data
- **WHEN** the PC, with its own repos, signs in to a cloud that already has the Mac's settings
- **THEN** the "Both have settings" dialog offers the three choices

#### Scenario: Empty cloud
- **WHEN** the first machine signs in to an empty cloud
- **THEN** its settings are uploaded without a question

#### Scenario: Choice dismissed
- **WHEN** the user closes the dialog without choosing
- **THEN** nothing is synced and the card shows a "Choose how to sync" button

### Requirement: Backup before the first sync
Before the cloud's copy is applied on a first sign-in (a choice made, or a blank machine taking the cloud's), the system SHALL copy `settings.json`, `accounts.json`, `repos.json`, `prompts.json` and every knowledge file to `<file>.before-sync-<time>` and list the copies as repairs.

#### Scenario: Merge chosen
- **WHEN** the user picks Merge
- **THEN** `repos.json.before-sync-<time>` and the other synced files' copies exist before anything is applied

### Requirement: Asked once per Firebase user
Once the first sync of a Firebase user has run on this machine, later sign-ins of the same user SHALL sync without asking; signing in as another user SHALL forget what was synced before and start over as a first sign-in.

#### Scenario: Signing in again
- **WHEN** the user signs out and signs in again with the same account
- **THEN** no choice dialog is shown and the sync runs newest-wins

### Requirement: Sync now
While signed in, Sync now (`POST /api/cloud/sync`) SHALL run a sync at once and update the last synced time; after an error it SHALL reconnect from scratch. It SHALL answer 409 when signed out or while the first-sign-in choice is pending.

#### Scenario: Sync now after an error
- **WHEN** the card shows a sync error and the user clicks Sync now
- **THEN** the server connects to Firebase again and syncs

### Requirement: Nothing of sync runs while signed out
With no Firebase config, or nobody signed in, the system SHALL NOT load any Firebase code, make any network request for sync or keep any sync timer; `cloud.json` and `cloud-session.json` are optional files (`data-storage` › "Optional files"), never created on load. The Firebase SDK SHALL be loaded only when signing in or restoring a saved login.

#### Scenario: Pre-sync folder starts
- **WHEN** the app starts on a data folder that never used sync
- **THEN** the Firebase SDK is not loaded, no sync timer runs, and no `cloud.json` or `cloud-session.json` is created

### Requirement: Signed out is the pre-sync app
While signed out the app SHALL look and behave as before sync existed: no repo is `path-missing` (a repo that needs its path shows unreachable instead), no prompt, dialog, alert or badge about sync appears besides the signed-out Cloud sync card, and the sidebar shows no sync state.

#### Scenario: Leftover needs-path while signed out
- **WHEN** `cloud.json` lists repo `app` as needing its path and nobody is signed in
- **THEN** `GET /api/repos` shows `app` as not needing a path and not `path-missing`

### Requirement: Older data folders load untouched
A data folder from before sync SHALL load with no migration and no rewritten file: a field sync added to `repos.json`, `accounts.json`, `settings.json`, `prompts.json` or a knowledge file SHALL be allowed to be missing and SHALL NOT be written into a file that lacks it, and sync state SHALL live only in `cloud.json` and `cloud-session.json`.

#### Scenario: Pre-sync folder unchanged
- **WHEN** the app starts on a pre-sync data folder and serves its pages
- **THEN** every file in the folder is byte-for-byte the same as before the start

### Requirement: Downgrades lose nothing
A data folder that has synced SHALL still parse, field for field, with the previous release's schemas, so an older build that rewrites the files drops nothing sync needs. An edit an older build made while sync was off SHALL count as newer than the cloud on the next sync.

#### Scenario: Edited by an older build
- **WHEN** an older build changes a repo's labels while sync is off and the new build starts again with the saved login
- **THEN** the cloud gets the older build's labels

### Requirement: Sign out
Sign out SHALL upload edits still waiting (only when online), waiting at most 3 seconds for a sync still running (quitting the app waits the same), stop the listener, delete `cloud-session.json`, keep every other local file as it is, and make the app the signed-out one at once without a restart: later edits stay local, no cloud change arrives, and no repo is path-missing.

#### Scenario: Edits after signing out
- **WHEN** the user signs out and then changes the base prompt
- **THEN** nothing is uploaded and `cloud-session.json` no longer exists

### Requirement: Sync errors never block the app
A missing or bad config, an expired login, Firebase down or no network SHALL NOT block startup, the queue or a run. The error SHALL show only in the Cloud sync card and, while signed in, the sidebar's sync state. A saved login that no longer restores, or a config removed from the environment, SHALL leave the app signed out with local data kept.

#### Scenario: Bad API key
- **WHEN** the saved config has an invalid API key at startup
- **THEN** a queued task still runs to needs-review
- **AND** the card shows the error with state "Sync error"

### Requirement: Retry backoff
After an error while signed in, the system SHALL reconnect after 30 seconds, doubling each time up to 15 minutes, only while a window of the app is the active one (told by the page); a retry due while no window is active SHALL wait for one. Coming back to the window while Firebase is unreachable SHALL reconnect at once, at most every 5 seconds. Signing out SHALL stop retrying.

#### Scenario: Window in the background
- **WHEN** sync is in error and no window of the app is the active one
- **THEN** no reconnect attempt is made until a window becomes active

### Requirement: Corrupt cloud files
A corrupt `cloud.json` or `cloud-session.json` is backed up as an optional file (`data-storage` › "Optional files"); the app SHALL then start signed out.

#### Scenario: Unreadable session file
- **WHEN** `cloud-session.json` is invalid at startup
- **THEN** it is moved to `cloud-session.json.corrupt-<time>` and the cloud status is `signed-out`

### Requirement: Cloud endpoints never fail with 500 when signed out
Signed out, `GET /api/cloud/status` and `POST /api/cloud/sign-out` SHALL answer 200 with `state: "signed-out"`, `PUT /api/cloud/config` and `POST /api/cloud/sign-in` SHALL work as described above (they are how sync is set up), and `POST /api/cloud/choice`, `/sync` and `/take-over` SHALL answer with a 4xx. No cloud endpoint SHALL answer 500 while signed out. New response fields SHALL be optional and additive.

#### Scenario: Sync while signed out
- **WHEN** a signed-out app receives `POST /api/cloud/sync`
- **THEN** it answers 409

#### Scenario: Saving the config while signed out
- **WHEN** a signed-out app with no environment config receives a valid `PUT /api/cloud/config`
- **THEN** it answers 200 and the config is saved in `cloud.json`

### Requirement: Sidebar sync state
While signed in, the sidebar SHALL show the sync state (Connecting…, Syncing…, Synced, Offline, Choose how to sync, Sync error), linking to the Account page, with the error as its tooltip, warning or danger colour for trouble, and a spinner only while syncing. Signed out it SHALL show nothing.

#### Scenario: Offline
- **WHEN** a signed-in machine loses its connection
- **THEN** the sidebar shows "Offline" in the warning colour

### Requirement: Repos-need-their-path alert
While signed in and one or more shown repos need their path on this machine, every page SHALL show an alert at the top ("2 repos need their path on this PC. Set them on the Repos page.") linking to the first such repo on the Repos page. Closing it SHALL hide it until the app is opened again.

#### Scenario: Alert closed
- **WHEN** the user closes the alert
- **THEN** it stays hidden while the app is open and shows again after a restart if a repo still needs its path

### Requirement: Second Antigravity subscription kept blocked
When a pulled local Gemini (Antigravity) subscription arrives on a machine that already has a local Gemini subscription, the system SHALL keep it blocked exactly as `Second Cursor subscription kept blocked` keeps a second Cursor subscription, with the reason that only one Gemini account can log in on this computer.

#### Scenario: Two Gemini accounts
- **WHEN** the PC has `pc-gemini` and pulls `mac-gemini` (both Gemini, local)
- **THEN** `mac-gemini` is listed logged out with a block reason starting "Only one Gemini account can log in"

### Requirement: Antigravity settings sync
The system SHALL sync Antigravity's model, permission mode, limit patterns and each machine's own command with the other General settings, once they exist; a pulled settings document without them SHALL keep this machine's.

#### Scenario: Gemini model set on the Mac
- **WHEN** the Mac sets Gemini's model while both machines are signed in
- **THEN** the PC runs Gemini with that model after the next sync
