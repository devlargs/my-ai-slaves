# repo-scripts Specification

## Purpose

Let the user start and stop a repo's package.json scripts (dev servers, builds, tests) from the app, locally or on the repo's SSH host, watch their output, and see every running script and its ports on one page.

## Requirements

### Requirement: List a repo's package.json scripts
The Repos page SHALL show, in a Scripts tab of each repo (`repo-management` › "Tabs on an opened repo"), the scripts from the package.json at the repo's root, in file order, each as `<package manager> run <name>` with its command. The package manager SHALL be the one named in package.json's `packageManager`, else the one whose lockfile is present (pnpm, yarn, bun), else npm.

#### Scenario: pnpm repo
- **WHEN** a repo has `pnpm-lock.yaml` and no `packageManager` field
- **THEN** its scripts show as `pnpm run <name>`

#### Scenario: No package.json
- **WHEN** the repo's root has no package.json
- **THEN** the section says "No package.json at the repo's root."

#### Scenario: Invalid package.json
- **WHEN** package.json is not valid JSON
- **THEN** the section shows "The repo's package.json isn't valid JSON."

### Requirement: Scripts of a repo on an SSH host
A repo on an SSH host SHALL have its package.json read on that host; when that read fails for any reason (the file is missing, or ssh fails) the section SHALL say there is no package.json.

#### Scenario: Host down
- **WHEN** the Scripts section of a repo on an unreachable host is opened
- **THEN** it says "No package.json at the repo's root."

### Requirement: Run a script
Clicking Run SHALL start `<package manager> run <script>` in the repo's folder, on this computer or on the repo's SSH host (see remote-repos), with a clean environment (see security). A script not in package.json SHALL be refused, and a script already running SHALL NOT be started a second time. On Windows a script whose name `cmd.exe` would not pass through untouched SHALL be refused.

#### Scenario: Run a dev server
- **WHEN** the user clicks Run on `dev`
- **THEN** `npm run dev` starts in the repo's folder and its row shows running with its output open

#### Scenario: Already running
- **WHEN** the user asks to run `dev` while it runs
- **THEN** it is refused with `"dev" is already running.`

#### Scenario: Remote repo
- **WHEN** the repo is on SSH host `devbox`
- **THEN** the script runs on `devbox` in the repo's path there

### Requirement: Live script output
The app SHALL keep the latest run of each script with its output (the last 256 KB) while the app runs and stream new output to an open view, applied 10 times a second in the active window and once a second otherwise. A run's end SHALL show done, failed (with its exit code) or stopped; a missing command SHALL show "Command not found: <command>". A run SHALL count as ended at most 2 seconds after its process exits, even if a leftover child holds its output open.

#### Scenario: Script fails
- **WHEN** a script exits with code 3
- **THEN** its row shows "failed (3)" and its output is kept

#### Scenario: Leftover child process
- **WHEN** a script exits but a background process it started keeps writing to the same output
- **THEN** the run shows as ended about 2 seconds after the script's exit

#### Scenario: Reopening the page
- **WHEN** the user opens a repo's Scripts again while a script runs
- **THEN** the run's output so far is shown and new output keeps arriving

### Requirement: Script runs are not kept across restarts
Script runs and their output SHALL be kept in memory only, so after the app restarts no earlier run is shown.

#### Scenario: App restarted
- **WHEN** the app restarts after a script ran
- **THEN** the repo's Scripts section shows no earlier run

### Requirement: Stop a script
Stop SHALL end the script and everything it started: on macOS/Linux by signalling its process group with INT, then TERM after 3 seconds and KILL after 8; on Windows by ending the whole process tree at once, with no gentler signal first; on an SSH host by signalling the remote process tree. On macOS a run SHALL stay running while anything it started is still in its process group, even after the script's own process has exited, so Stop still reaches it. The run SHALL then show stopped.

#### Scenario: Dev server started by the script
- **WHEN** the user stops `npm run dev` which started a dev server child process
- **THEN** the dev server process ends too and the run shows stopped

#### Scenario: Script exited, dev server still running
- **WHEN** on macOS a script's own process exits while a server it started keeps running
- **THEN** the run still shows running, and Stop ends that server and shows the run stopped

### Requirement: Scripts stop with the app and with their repo
The system SHALL stop every running script when the app quits, and the scripts of a repo when that repo is removed. A repo whose removal is refused SHALL keep its scripts running.

#### Scenario: App quits
- **WHEN** the app shuts down with two scripts running
- **THEN** both scripts are stopped

### Requirement: Running Scripts page
The Running Scripts page SHALL list every script running now across shown repos, oldest first, each with its command line, repo name, SSH host, start time, its ports, a Repo link to that repo's card, a Re-run button, a Stop button and its live output on expanding the row; with none it SHALL say "No scripts are running." and point to the Repos page. Scripts of hidden repos SHALL NOT be listed (see visibility).

#### Scenario: Two scripts running
- **WHEN** `dev` in repo A and `test:watch` in repo B are running
- **THEN** both are listed with Re-run and Stop buttons and a Repo link to `#/repos?repo=<id>`

#### Scenario: Stop from the page
- **WHEN** the user clicks Stop on a row
- **THEN** that script is stopped and its row disappears

### Requirement: Ports as localhost links
For each running script the page SHALL show the TCP ports its processes listen on (the script's process tree; on this computer also every process in its process group): as `http://localhost:<port>` links for scripts on this computer, as plain `:<port>` badges for scripts on an SSH host (read on that host), "no port" when none, and "port unknown" when they couldn't be read. Ports SHALL be read only when the page asks, on macOS, Linux and Windows alike.

#### Scenario: Local dev server
- **WHEN** a local script's child listens on port 5173
- **THEN** the row shows a `:5173` link to `http://localhost:5173`

#### Scenario: Lookup fails
- **WHEN** the port lookup command fails
- **THEN** the row shows "port unknown"

### Requirement: Port refresh only while looked at
The page SHALL re-read the ports every 5 seconds only while it is open, at least one script runs, and the window is the active one; it SHALL read them again when the window becomes active, and offer a Refresh button. Ports SHALL NOT be read otherwise.

#### Scenario: Window in the background
- **WHEN** the Running Scripts page is open but the window is not active
- **THEN** no port lookup runs until the window is active again

### Requirement: List refetched on script changes
Whenever a script starts or ends, every open window's Running Scripts page and sidebar count SHALL update without a reload.

#### Scenario: Script ends elsewhere
- **WHEN** a script stops from the Repos page while the Running Scripts page is open
- **THEN** its row is removed without a reload

### Requirement: Sidebar count
The sidebar SHALL show the number of scripts running now next to Running Scripts, fetched without reading ports.

#### Scenario: Count
- **WHEN** three scripts are running
- **THEN** the sidebar shows 3 for Running Scripts and no port lookup runs for it

### Requirement: Repos with running scripts open on the Repos page
The Repos page SHALL report which repos have a script running, so their cards start expanded in list view and their tiles show a running marker in grid view (`repo-management` › "Repo tiles in grid view"), and the Scripts tab SHALL show "<n> running", whichever tab is open (on windows under 640 px, a live dot with that text for screen readers).

#### Scenario: Header count
- **WHEN** one of a repo's scripts runs
- **THEN** its Scripts tab shows "1 running"

#### Scenario: Running marker on a tile
- **WHEN** the Repos page opens in grid view while a script of `app` is running
- **THEN** the `app` tile shows the running marker

### Requirement: Re-run a running script
Re-run on the Running Scripts page SHALL stop the script as Stop does and, once its run has ended, start the same script in the same repo again (see "Run a script"). While it does, that row's Re-run and Stop SHALL be disabled.

#### Scenario: Re-run from the page
- **WHEN** the user clicks Re-run on the `npm run web` row
- **THEN** the script is stopped, `npm run web` starts again in the same repo, and the row shows the new run's start time
