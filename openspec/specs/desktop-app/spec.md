# desktop-app Specification

## Purpose

The Electron desktop app for macOS and Windows: it picks and remembers the data folder, runs the bundled server on
Electron's own Node, shows the same web UI in its own window, and stops the server cleanly when it quits.

## Requirements

### Requirement: Data folder chosen on first launch
The system SHALL, when no data folder is saved, show a welcome dialog asking the user to choose the folder that holds the app's data (Choose Folder… / Quit), SHALL remember the choice in `desktop.json` in Electron's user data folder, and SHALL quit without starting the server when the user cancels.

#### Scenario: First launch
- **WHEN** the app opens with no `desktop.json` data folder
- **THEN** a "Welcome to My AI Slaves" dialog asks to choose a folder
- **AND** after a folder is picked it is created if needed, saved in `desktop.json` and the server starts on it

#### Scenario: Cancel on first launch
- **WHEN** the user picks Quit or cancels the folder picker
- **THEN** the app quits and nothing is written

### Requirement: Picking a folder keeps data separate from other files
The system SHALL use a picked folder as is when it is empty (ignoring `.DS_Store`, `Thumbs.db`, `desktop.ini`) or already holds the app's data (`settings.json`, `accounts.json`, `repos.json`, `queue.json` or `prompts.json`), SHALL use the `.data` inside a picked checkout that has one with the app's data, and otherwise SHALL ask whether to use a new "My AI Slaves" folder inside it, the folder as is, or choose another.

#### Scenario: Picking a checkout
- **GIVEN** a checkout whose `.data` holds `queue.json`
- **WHEN** the user picks the checkout folder itself
- **THEN** its `.data` folder is used

#### Scenario: Folder with other documents
- **WHEN** the user picks `Documents`, which holds unrelated files
- **THEN** a dialog offers `Use "My AI Slaves" Inside It`, "Use the Folder As Is" and "Choose Another…"

### Requirement: Missing saved data folder
The system SHALL, when the saved data folder no longer exists, warn that it is missing and offer Choose Folder…, Create It Again, or Quit.

#### Scenario: Drive not connected
- **GIVEN** the saved folder is on a drive that isn't connected
- **WHEN** the app opens
- **THEN** "The data folder is missing" offers Choose Folder…, Create It Again and Quit
- **AND** Create It Again creates the same path and starts on it

### Requirement: Changing the data folder
The system SHALL let the user switch to another data folder (menu "Change Data Folder…" or the Settings Desktop app card), SHALL confirm with a restart dialog saying nothing is moved or copied, running tasks are stopped and Claude logins in a new folder need logging in again, and on Restart SHALL save the folder and relaunch on it, leaving the old folder untouched.

#### Scenario: Switch folders
- **WHEN** the user picks a different folder and confirms Restart
- **THEN** `desktop.json` names the new folder and the app relaunches using it
- **AND** the old folder's files are unchanged

#### Scenario: Same folder picked
- **WHEN** the user picks the folder already in use
- **THEN** nothing happens

### Requirement: Environment overrides
The system SHALL use `SLAVES_DATA_DIR`, when set, as the data folder without asking or saving it, and `SLAVES_PORT`, when set, instead of port 3005, so a test copy can run next to the user's own app; a relaunch after changing the data folder SHALL drop `SLAVES_DATA_DIR` so the new folder is used.

#### Scenario: Scratch copy
- **WHEN** the app starts with `SLAVES_DATA_DIR=/tmp/x SLAVES_PORT=3105`
- **THEN** it runs on `/tmp/x` at port 3105 and `desktop.json` is not changed

### Requirement: Bundled server
The system SHALL start the bundled server as a separate background process, using the Node runtime built into the app (no Node install needed), on the chosen data folder and port and serving the bundled web UI, with no console window on Windows and its output appended to `server.log` in the app's logs folder, and SHALL open the window only once the server reports it is ready.

#### Scenario: Normal start
- **WHEN** the data folder is known
- **THEN** the server child starts on port 3005 with the data folder and bundled web folder
- **AND** the window loads `http://localhost:3005` after the server's ready message

### Requirement: Server log kept across starts
The system SHALL append each start's output to `server.log` after a start marker line (time, port, data folder), SHALL keep the log across restarts while it is under 5 MB, and SHALL move a larger log to `server.previous.log` (replacing the older one) before the next start.

#### Scenario: Crash then restart
- **WHEN** the server crashes and the app is opened again
- **THEN** the crash's output is still in `server.log`

#### Scenario: Log past 5 MB
- **WHEN** the app starts and `server.log` is over 5 MB
- **THEN** it becomes `server.previous.log` and a new `server.log` is started

### Requirement: Refusing to start when the port is taken
The system SHALL NOT run two copies on one port: when the server reports its port is in use, the app SHALL show "Port <port> is already in use" (probably already running from `npm run dev` or `npm start`) with a Quit button and quit; a second launch of the desktop app SHALL focus the running one instead.

#### Scenario: npm run dev already running
- **GIVEN** `npm run dev` is listening on 3005
- **WHEN** the desktop app opens
- **THEN** it shows "Port 3005 is already in use" and quits

#### Scenario: Opened twice
- **WHEN** the user opens the app while it is already running
- **THEN** the running window is shown and focused and no second server starts

### Requirement: Startup failures and crashes are reported
The system SHALL show "My AI Slaves couldn't start" with the server's own reason (such as a data file written by a newer version) and the log path when the server exits while starting, and SHALL show "The My AI Slaves server stopped unexpectedly" with Restart, Open Log and Quit when it exits later.

#### Scenario: Data written by a newer build
- **WHEN** the server refuses to start because a data file is from a newer version
- **THEN** the dialog shows that message with Open Log and Quit

#### Scenario: Crash while running
- **WHEN** the server exits unexpectedly
- **THEN** the dialog says running tasks will show as interrupted
- **AND** Restart starts the server again and reloads the window, Open Log opens the log and asks again

### Requirement: Login shell PATH on macOS
The system SHALL, on every platform except Windows (macOS is the supported one), read the PATH of the user's interactive login shell (giving up after 8 s, ignoring whatever the rc files print) and run the server with it, merged with the inherited PATH and the usual CLI folders (`~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, system folders), first occurrence winning, and SHALL set `LANG=en_US.UTF-8` when no locale is set; on Windows it SHALL use the inherited environment as is.

#### Scenario: Opened from the Dock on macOS
- **GIVEN** `claude` and `gh` are on the PATH set in `~/.zshrc`
- **WHEN** the app is opened from the Dock
- **THEN** the server, and every CLI and git it runs, finds them

#### Scenario: Windows
- **WHEN** the app starts on Windows
- **THEN** the login shell is not read and the user's PATH is used unchanged

### Requirement: Clean shutdown on quit
The system SHALL, when the app quits, ask the server to shut down over its own connection to it (not a signal, which Windows can't deliver) so it records running tasks as interrupted and stops its runs, every running repo script and logins (runs and scripts at the same time), and SHALL force-kill it only after 35 seconds; the server SHALL also stop when the desktop app's connection to it goes away, including while the server is still starting.

#### Scenario: Quit with a task running
- **WHEN** the user quits while a task runs
- **THEN** the server stops the run, marks the task interrupted, stops running scripts and exits
- **AND** the app quits after the server has exited

#### Scenario: Quit with a slow run and a script
- **WHEN** the user quits while a task's CLI takes 15 seconds to stop and a repo script runs
- **THEN** the script is stopped without waiting for the run, and the server exits before it would be force-killed

#### Scenario: Desktop app crashes
- **WHEN** the desktop process disappears
- **THEN** the server shuts down instead of outliving it

#### Scenario: Desktop app killed during server startup
- **WHEN** the desktop process disappears before the server has finished starting
- **THEN** the server exits instead of keeping the port

### Requirement: Window behaviour
The system SHALL open one window (1440x920, at least 360x480) that loads only the app's own `localhost`/`127.0.0.1` origin, SHALL open every other http(s) or mailto link in the default browser and ignore other schemes, SHALL keep running in the Dock when the window is closed on macOS and quit when it is closed on Windows, and SHALL throttle background work only while the window is minimized or hidden.

#### Scenario: GitHub link clicked
- **WHEN** the page opens `https://github.com/...`
- **THEN** it opens in the default browser, not in the app window

#### Scenario: Window closed on macOS
- **WHEN** the user closes the window on a Mac
- **THEN** the app and its queue keep running and clicking the Dock icon shows the window again

#### Scenario: Window closed on Windows
- **WHEN** the user closes the window on Windows
- **THEN** the app quits (shutting the server down cleanly)

### Requirement: Desktop bridge only for the app's own page
The system SHALL give the page a small set of desktop actions (app info, open or change the data folder, open the log, update state, check, install, open the release page, update-state changes) and no other access to the computer, and SHALL refuse every call that doesn't come from the app's own window and origin with "Not allowed".

#### Scenario: Call from another frame
- **WHEN** a call arrives from a page that isn't the app's own origin in its own window
- **THEN** it is refused with "Not allowed"

### Requirement: System notifications from the server
The system SHALL show a silent system notification when the server asks for one (title up to 200 characters, body up to 500), only while the app's window isn't focused, and clicking it SHALL show and focus the window.

#### Scenario: Window in the background
- **GIVEN** the window isn't focused
- **WHEN** the server sends a notification
- **THEN** a silent system notification appears and clicking it brings the window forward

#### Scenario: Window in use
- **WHEN** the window is focused
- **THEN** no notification is shown

### Requirement: App menu
The system SHALL provide Open Data Folder (Cmd/Ctrl+Shift+D), Change Data Folder… and Open Server Log under File, and Check for Updates… in the app menu on macOS or under File on Windows, plus the standard Edit, View and Window menus.

#### Scenario: macOS menu
- **WHEN** the app runs on a Mac
- **THEN** "Check for Updates…" is in the My AI Slaves menu next to About

#### Scenario: Windows menu
- **WHEN** the app runs on Windows
- **THEN** "Check for Updates…" and Quit are under File

### Requirement: Desktop app card on Settings
The system SHALL show a "Desktop app" card on the Settings page only inside the desktop app, with the app version and update line (see desktop-updater), the data folder path with Open and Change… buttons, and an "Open server log" button.

#### Scenario: In a browser
- **WHEN** the UI is opened from `npm run dev` in a browser
- **THEN** the Desktop app card is not shown

#### Scenario: In the desktop app
- **WHEN** Settings opens in the desktop app
- **THEN** the card shows `My AI Slaves v<version>`, the data folder with Open / Change…, and Open server log

### Requirement: Wake from sleep passed to the server
When the computer wakes from sleep, the desktop app SHALL tell its server process at once (on macOS and Windows), so the server can confirm which machine is active before it starts anything (see `active-machine`, "Reconnect on wake").

#### Scenario: Lid opened
- **WHEN** the Mac wakes from sleep with the desktop app running
- **THEN** the server is told about the wake within a second and reconnects to Firebase if signed in

### Requirement: Data folder size on Settings
The Desktop app card on Settings SHALL show, under the data folder path, the total size and file count of everything in
the data folder, and its biggest top-level files and folders (up to five) with their sizes. It SHALL be measured when the
card opens and when the user clicks Refresh, never in the background.

#### Scenario: Folder size shown
- **WHEN** Settings opens in the desktop app and the data folder holds 1.2 GB in 4,812 files, most of it in `cli-config`
- **THEN** the card shows "Uses 1.2 GB · 4,812 files" and lists `cli-config` first with its size

#### Scenario: Refresh
- **WHEN** a task adds attachments and the user clicks Refresh on the card
- **THEN** the size is measured again and shows the new total

### Requirement: Data folder size measured without reading files
The data folder's size SHALL be measured from file sizes only: no file in it is opened or read (CLI logins included), and
links inside it are not followed.

#### Scenario: Link to a big folder
- **WHEN** the data folder holds a link to a 10 GB folder elsewhere
- **THEN** the size doesn't include that folder

### Requirement: Data folder in a cloud drive
When the data folder is inside a cloud drive folder (Google Drive, iCloud Drive, OneDrive, Dropbox or Box) on macOS or
Windows, the Desktop app card SHALL name that drive and say the whole folder is synced to it.

#### Scenario: Folder in Google Drive
- **WHEN** the data folder is inside the user's Google Drive folder
- **THEN** the card says the folder is in Google Drive and everything in it is synced there
