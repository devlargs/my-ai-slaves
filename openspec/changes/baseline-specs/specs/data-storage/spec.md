# Spec Delta

## Purpose

Keeps all of the app's state in one local data folder of plain, pretty-printed JSON files that survive crashes, hand
edits, corrupt files and a newer build of the app writing the same folder, without ever losing what it cannot read.

## ADDED Requirements

### Requirement: One data folder
The system SHALL keep all of its state in one data folder: `.data/` at the project root, or the folder named by the `SLAVES_DATA_DIR` environment variable when it is set (the desktop app chooses its own; see desktop-app). The folder SHALL hold `settings.json`, `accounts.json`, `repos.json`, `queue.json`, `prompts.json`, `github-issues.json`, `knowledge/<repo>.json`, `activity/` and `attachments/`, plus the optional files listed under "Optional files".

#### Scenario: Scratch data folder
- **WHEN** the server starts with `SLAVES_DATA_DIR=/tmp/scratch`
- **THEN** every file it reads or writes is under `/tmp/scratch`
- **AND** nothing under the project's `.data/` is touched

#### Scenario: Fresh folder
- **WHEN** the server starts on an empty data folder
- **THEN** it creates `settings.json`, `accounts.json`, `repos.json`, `queue.json`, `prompts.json` and `github-issues.json` with their defaults, and the `knowledge/`, `cli-config/` and `activity/` folders

### Requirement: Pretty-printed versioned JSON
Every JSON data file SHALL be written as JSON with a 2-space indent and a trailing newline, and a file whose top level is an object SHALL start with a `schemaVersion` field holding the data version this build writes (currently 1).

#### Scenario: File shape on disk
- **WHEN** the app saves `settings.json`
- **THEN** the file's first key is `"schemaVersion": 1`, it is indented with 2 spaces and ends with a newline

### Requirement: Atomic writes
The system SHALL write a data file by writing `<file>.tmp`, flushing it to disk and renaming it over the file, so a crash leaves either the old or the new file whole. A `<file>.tmp` left by a crash SHALL be deleted when the file is next loaded. When the rename fails because another program holds the file open (Windows `EPERM` / `EBUSY` / `EACCES`), it SHALL be retried with a short backoff for about 1.5 seconds before failing.

#### Scenario: Crash mid-write
- **WHEN** the process dies after writing `queue.json.tmp` but before the rename
- **THEN** `queue.json` still holds the previous complete content
- **AND** on the next start `queue.json.tmp` is removed

#### Scenario: Sync client holds the file on Windows
- **WHEN** the rename fails with `EBUSY` twice and then succeeds
- **THEN** the write succeeds without an error

### Requirement: One write at a time per file
The system SHALL run every read and update of one data file one after another, process-wide, so two concurrent updates never overwrite each other's change.

#### Scenario: Concurrent updates both land
- **WHEN** five updates to `accounts.json` are started at the same moment, each changing a different account
- **THEN** after all of them finish the file holds all five changes

### Requirement: Updates are validated before writing
The system SHALL validate the full new content of a data file against its schema before writing it; content that fails validation SHALL be refused with an error and the file SHALL stay as it was. Every write to a data file SHALL go through this storage layer (atomic, validated, carrying unreadable values).

#### Scenario: Invalid update refused
- **WHEN** a change to `repos.json` produces content its schema rejects
- **THEN** the update fails with an error
- **AND** `repos.json` on disk is unchanged

### Requirement: Missing files created on load
A required data file that is missing on load SHALL be created with its defaults. A knowledge file SHALL be created blank (with its repo slug) the first time that repo's prompts are loaded, and only files named with a valid repo slug in `knowledge/` SHALL be loaded.

#### Scenario: Deleted queue file at startup
- **WHEN** `queue.json` is missing at startup
- **THEN** a new `queue.json` with an empty task list is written

### Requirement: Optional files
`cloud.json`, `cloud-session.json`, `usage-limits.json`, `ssh-hosts.json` and `platforms.json` SHALL be optional: missing means their defaults in memory, nothing is created on load, they are written only once something is saved to them, a corrupt one is backed up without a fresh copy being written, and removing one (as signing out does for `cloud-session.json`) deletes it.

#### Scenario: Optional file never created on load
- **WHEN** the server starts on a data folder without `usage-limits.json`
- **THEN** no `usage-limits.json` is created until a run reports usage limits

#### Scenario: Corrupt optional file
- **WHEN** `cloud.json` holds invalid JSON at startup
- **THEN** it is moved to `cloud.json.corrupt-<time>`
- **AND** no new `cloud.json` is written

### Requirement: Unreadable file backed up at startup
When a required data file cannot be read at startup (invalid JSON, or a shape the schema rejects outside any list), the system SHALL move it to `<file>.corrupt-<time>` (adding `-2`, `-3`… if that name is taken), write a fresh file with the defaults and log a warning naming the backup.

#### Scenario: Broken JSON
- **WHEN** `settings.json` contains `{ not json` at startup
- **THEN** it is renamed to `settings.json.corrupt-<time>`
- **AND** a default `settings.json` is written and the server starts

### Requirement: Invalid list items salvaged
When a data file is readable except for some list items the schema rejects (for reasons other than a value a newer build wrote), the system SHALL back the file up as `<file>.corrupt-<time>`, drop only those items, keep everything else, and write the result.

#### Scenario: One broken task
- **WHEN** `queue.json` has three tasks and one of them is missing its required `id`
- **THEN** the file is backed up, the broken task is dropped and the other two tasks are kept

### Requirement: Hand edits picked up while running
The system SHALL notice, on the next read or update, that a data file changed on disk since it last read or wrote it (by modification time and size) and take the file's new content. An edit that leaves the file unreadable SHALL be backed up as `<file>.corrupt-<time>` and the last good content written back. A required file deleted while the server runs SHALL be written back from the last known content; a deleted optional file SHALL count as never saved.

#### Scenario: Valid hand edit
- **WHEN** the user edits `settings.json` by hand while the app runs, changing `maxParallelTasks` to 3
- **THEN** the next read of the settings returns 3

#### Scenario: Broken hand edit undone
- **WHEN** the user saves `repos.json` by hand with a syntax error while the app runs
- **THEN** on the next read the broken file is moved to `repos.json.corrupt-<time>`
- **AND** the last good `repos.json` is written back

### Requirement: Repairs are listed
The system SHALL record every file it backed up and repaired since the server started (file, backup path, reason, dropped items, time), including the copies made before a first cloud sync, and serve them, oldest first, at `GET /api/data/recoveries` for the Settings page.

#### Scenario: Recovery listed
- **WHEN** `settings.json` was unreadable at startup and was backed up
- **THEN** `GET /api/data/recoveries` lists an entry for `settings.json` with outcome `recovered` and the backup path

### Requirement: Newer data version refused
When a data file's `schemaVersion` is greater than the version this build writes, the system SHALL refuse to start, leave the file exactly as it is, and report that the file was written by a newer version of the app (the desktop app shows this message).

#### Scenario: File from a newer release
- **WHEN** `queue.json` has `"schemaVersion": 2` and this build writes version 1
- **THEN** the server exits without changing `queue.json`
- **AND** the message names the file and says it was written by a newer version

### Requirement: Fields from a newer build kept
A field in a data file that this build's schema does not know SHALL be kept: it is not stripped on load and is written back unchanged on every write, at every level (nested objects and list items, matched by `id` or else by position).

#### Scenario: Unknown task field survives an update
- **WHEN** `queue.json` holds a task with a `sandbox` field this build doesn't know and the app updates that task's title
- **THEN** the written file still holds the task's `sandbox` field unchanged

### Requirement: Unknown option values kept
When a value is not one of the options this build knows (an unknown enum value) in a field that may be left out (an optional or defaulted field, or a record entry), the system SHALL use the default for it, SHALL NOT count the file as corrupt, and SHALL write the raw value back as long as this build does not write that field. Once this build assigns or deletes that field, its own value SHALL be written instead.

#### Scenario: Unknown reply mode kept
- **WHEN** a reply in `queue.json` has `mode: "debug"`, unknown to this build, and the app updates another field of the task
- **THEN** the written reply still has `mode: "debug"`
- **AND** no `.corrupt-` backup is made

#### Scenario: This build overwrites the field
- **WHEN** the app itself sets that reply's `mode` to `"auto"`
- **THEN** the written reply has `mode: "auto"`

### Requirement: List items with unknown required values kept
A list item that holds an unknown option value in a required field (for example a task whose `status` this build does not know) SHALL be hidden from this build and put back at its place in the list on every write, unless the list now holds an item with the same `id`.

#### Scenario: Task with an unknown status
- **WHEN** `queue.json` holds tasks 1, 2 and 3 and task 2 has `status: "paused"`, unknown to this build
- **THEN** the app lists only tasks 1 and 3
- **AND** after the app updates task 3 the file still holds tasks 1, 2 and 3 in that order, task 2 unchanged

### Requirement: Retired fields not carried
A top-level field that a schema's own migration removes on purpose (a knowledge file's old `basePrompt`) SHALL NOT be carried back into the file.

#### Scenario: Old base prompt in a knowledge file
- **WHEN** `knowledge/app.json` has a top-level `basePrompt` and the app saves that repo's prompts
- **THEN** the written file has no `basePrompt` field

### Requirement: No rewrite without a change
On load the system SHALL rewrite a data file only when normalising it changes its text (a default filled in, key order, formatting); a file already in normal form SHALL be left untouched.

#### Scenario: Normal file left alone
- **WHEN** the server starts on files it wrote itself and nothing changed
- **THEN** no data file's content or modification time changes

### Requirement: Activity log is append-only JSON Lines
The system SHALL log task activity to `activity/NNNN_activity.jsonl` (`0001`, `0002`, …), one JSON entry per line, only ever appending to a file and never rewriting it. Entries arriving while a write waits SHALL be appended together in one write (the server waits up to about one second to batch them), and anything still waiting SHALL be written when the server shuts down.

#### Scenario: Entries appended
- **WHEN** a run logs ten entries in quick succession
- **THEN** the current `.jsonl` file grows by ten lines and its earlier lines are byte-for-byte unchanged

### Requirement: Activity file rotation
Before appending would make the current activity file larger than 5 MB, the system SHALL start the next numbered `.jsonl` file. An entry SHALL never be split across files; an entry larger than 5 MB SHALL get a file to itself.

#### Scenario: Rotation at 5 MB
- **WHEN** `0003_activity.jsonl` is 4.99 MB and a 20 KB entry is appended
- **THEN** the entry is written to a new `0004_activity.jsonl`

### Requirement: Older activity files still read
The system SHALL still read older `NNNN_activity.json` files (one JSON document each) for history, and SHALL never write to them; when the newest activity file is such a file, new entries SHALL go to a new `.jsonl` file with the next number. An unreadable older file SHALL be backed up as `.corrupt-<time>` and its entries left out of history.

#### Scenario: Legacy file present
- **WHEN** the activity folder holds `0001_activity.json` and nothing else
- **THEN** its entries appear in History and the next entry is written to `0002_activity.jsonl`

### Requirement: Damaged activity lines tolerated
On startup, a partial last line in a `.jsonl` file (a crash mid-append) SHALL be cut off so the next line starts clean, and lines that don't parse SHALL be skipped with one warning per file; the rest of the file SHALL still be read.

#### Scenario: Crash mid-append
- **WHEN** the last line of the current activity file is half an entry with no newline
- **THEN** on the next start that partial line is removed and the complete lines before it are kept

### Requirement: Activity index
The system SHALL keep `activity/activity-index.json` with per-task summaries, every run's token usage and which files hold each task's entries, so a start reads only what the index does not cover yet. The index SHALL be rebuilt from the activity files when it is unreadable or doesn't match them: an indexed file is missing or shrank, an older `.json` file changed size, or an unindexed file sits among the indexed ones.

#### Scenario: Index matches
- **WHEN** the server restarts and the index covers every activity file at its current size except the current file
- **THEN** only the current file's lines past the indexed size are read

#### Scenario: Index out of date
- **WHEN** a file named in the index has been deleted
- **THEN** the index is rebuilt from the activity files that exist and saved again

### Requirement: Activity written by another process picked up
The system SHALL pick up activity lines and new activity files written to the same folder by another process (the other computer of a shared data folder) when it looks again, without counting any entry twice, whichever process saved the index last.

#### Scenario: Other computer's lines
- **WHEN** the other computer appends entries for a task to the shared current activity file and this computer's window becomes the active one
- **THEN** that task's History on this computer includes those entries, each once

### Requirement: Attachments stored outside repos
The system SHALL store each pasted or uploaded file as `attachments/<id>/<name>` with `attachments/<id>/meta.json`, outside every repository, with owner-only permissions. An empty file SHALL be refused with 400 and a file over 20 MB with 413. The file name SHALL be made safe (no path parts, no names Windows refuses, never `meta.json`), and a file SHALL be marked as an image only when its bytes are PNG, JPEG, GIF or WebP.

#### Scenario: Oversized upload
- **WHEN** the user attaches a 25 MB file
- **THEN** the upload is refused with status 413 and nothing is written under `attachments/`

#### Scenario: Claimed image type
- **WHEN** a file named `x.png` with type `image/png` contains HTML
- **THEN** it is stored as `application/octet-stream`

### Requirement: Unused attachments swept
On startup the system SHALL delete attachment folders older than one day that no task, draft or saved prompt refers to, here and on every repo host.

#### Scenario: Abandoned draft file
- **WHEN** an attachment was saved two days ago and nothing refers to it
- **THEN** its folder is deleted at the next start

### Requirement: Queue changes from another computer shown
When `queue.json` is changed by someone else (the other computer of a shared data folder, or a hand edit), the system SHALL push the current queue to the page and SHALL NOT start any task because of it. Its own writes SHALL NOT count as such a change.

#### Scenario: Other computer marks a task finished
- **WHEN** the other computer writes `queue.json` with a task marked finished
- **THEN** this computer's open Queue page shows the change within a few seconds
- **AND** no task is started here as a result

#### Scenario: Own write is not news
- **WHEN** this computer queues a task
- **THEN** no "changed elsewhere" update is sent for that write

### Requirement: When the queue is looked at again
The system SHALL notice an outside change to `queue.json` through a watch on the data folder (settling for about 300 ms), on every read of the queue, whenever a window of the app becomes the active one (also re-reading the activity log), and at about 0, 2, 5, 15, 30, 60 and 120 seconds after this machine is locked or takes over. It SHALL use no timer otherwise.

#### Scenario: Late cloud-drive delivery after a take over
- **WHEN** this machine takes over and the other computer's last queue change reaches the shared folder 30 seconds later without a folder event
- **THEN** a scheduled re-check notices it and the page is updated

#### Scenario: Folder cannot be watched
- **WHEN** the data folder cannot be watched
- **THEN** a warning is logged, the app starts, and a changed queue is still noticed on the next read or window focus
