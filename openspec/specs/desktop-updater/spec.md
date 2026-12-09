# desktop-updater Specification

## Purpose

In-app updates of the desktop app from the project's GitHub Releases: finding a newer build for this machine, proving it
was signed by the project's CI and matches its checksum, installing it in place and reopening the app.

## Requirements

### Requirement: Automatic and manual update checks
The system SHALL check for updates 10 seconds after launch and every 6 hours (not while an update is downloading or installing), and on demand from the menu's "Check for Updates…", the sidebar's check button and the Settings Desktop app card; only one check SHALL run at a time.

#### Scenario: Launch
- **WHEN** the desktop app has been open 10 seconds
- **THEN** it checks GitHub for a newer release

#### Scenario: Check during a download
- **WHEN** a check is asked for while an update downloads
- **THEN** the current state is returned and no new check starts

### Requirement: Finding the newest release for this machine
The system SHALL read both the 20 most recent releases and the release GitHub marks latest (either can lag), SHALL skip drafts and pre-releases, and SHALL offer the highest version strictly newer than the running one (compared numerically, with or without a leading `v`) that has an installer for this machine: the NSIS `.exe` on Windows, the `-<arch>.dmg` on macOS; Linux gets no update.

#### Scenario: Latest release lags behind the list
- **GIVEN** the list holds v0.1.95 and `/releases/latest` still answers v0.1.94
- **WHEN** v0.1.94 is running
- **THEN** v0.1.95 is offered

#### Scenario: Newest release has no build for this Mac
- **GIVEN** v0.1.96 has no `-arm64.dmg` and v0.1.95 has one
- **WHEN** v0.1.94 runs on Apple Silicon
- **THEN** v0.1.95 is offered

#### Scenario: Up to date
- **WHEN** no release is newer than the running version
- **THEN** the state is "latest" ("This is the latest version")

### Requirement: Downloads come only from this repo's releases over https
The system SHALL accept only installer and signature assets whose URL is this repo's GitHub release-asset API URL, and SHALL follow at most 5 redirects, each of which must be https to `api.github.com`, `github.com`, `objects.githubusercontent.com` or `release-assets.githubusercontent.com`; the page SHALL only ever learn the version, never choose what is downloaded.

#### Scenario: Redirect to another host
- **WHEN** a download redirects to a host outside the allowlist or to plain http
- **THEN** the download stops with "Update download blocked: untrusted or non-https URL"

#### Scenario: Asset from another repo
- **WHEN** a release's installer URL isn't this repo's asset API URL
- **THEN** no update is offered for it

### Requirement: No token unless GitHub rate-limits
The system SHALL ask GitHub without a token, and only when an answer is 403 or 429 SHALL retry with `GH_TOKEN` or `GITHUB_TOKEN` (from the server's environment), else the GitHub CLI's `gh auth token`; the token SHALL be sent only to `api.github.com`, never to the storage host a download redirects to, and SHALL never be stored.

#### Scenario: Rate-limited with gh logged in
- **GIVEN** no `GH_TOKEN` / `GITHUB_TOKEN` is set and `gh` is logged in
- **WHEN** GitHub answers the check with 429
- **THEN** the check is retried once with `gh auth token`'s token

#### Scenario: Rate-limited with no token
- **WHEN** GitHub answers 403/429 and no token can be found
- **THEN** the state is an error: "GitHub is rate-limiting update checks from this network. Try again later, or log in the GitHub CLI (gh auth login)."

### Requirement: Installer signature verified against a pinned key
The system SHALL install an update only when the release's `<installer>.sig` asset (read first, at most 1 KB) is a valid Ed25519 signature, by one of the public keys pinned in the app, of the text `my-ai-slaves update v1` with the installer's asset name, the version without `v` and its lowercase sha256; anything malformed SHALL count as invalid.

#### Scenario: Asset replaced without the key
- **GIVEN** an installer was replaced on GitHub together with a matching GitHub digest, but the `.sig` wasn't made with a pinned key
- **WHEN** the user installs it
- **THEN** it fails with "the installer's signature doesn't match this app's signing key, so it wasn't installed"

#### Scenario: Genuine installer passed off as another version
- **WHEN** a signed installer is offered under another version or another platform's asset name
- **THEN** its signature doesn't verify and it isn't installed

#### Scenario: Either pinned key
- **WHEN** a release is signed with the second pinned key
- **THEN** it verifies

### Requirement: Checksum verified before running
The system SHALL download the installer to a fresh, private temp folder under a random name, SHALL refuse it when its size differs from Content-Length ("Update download incomplete") or its sha256 differs from the signed one ("Update rejected: checksum mismatch"), SHALL hash it again right before running it ("the installer changed after it was checked"), and SHALL delete a refused or failed download.

#### Scenario: Corrupted download
- **WHEN** the downloaded file's sha256 doesn't match
- **THEN** the file is deleted and the state shows "Update failed: Update rejected: checksum mismatch"

#### Scenario: Connection goes quiet
- **WHEN** the download receives nothing for 30 seconds
- **THEN** it fails instead of staying on "Downloading…"

### Requirement: Updates without a checksum or signature are manual only
The system SHALL offer a newer release that has no sha256 digest or no `.sig` asset only for manual download ("manual" state): it SHALL say it can't install from the app and offer the release page, and SHALL refuse to install it.

#### Scenario: Release without a .sig
- **WHEN** the newest release lacks the installer's `.sig`
- **THEN** Settings says "Version <v> is available, but has no checksum to verify it, so it can't install from the app." with a Release page button
- **AND** the sidebar shows "Get v<v> on GitHub"

### Requirement: Downloads picked for the Mac's real chip
The system SHALL pick the macOS download for the machine's real CPU: an x64 build that macOS is translating through Rosetta SHALL download the `-arm64.dmg`.

#### Scenario: Intel build on Apple Silicon
- **GIVEN** the x64 build runs under Rosetta
- **WHEN** an update is found
- **THEN** the offered download is the `-arm64.dmg`

### Requirement: Rosetta copy offers the Apple Silicon build
The system SHALL, when the Intel build runs under Rosetta, offer the Apple Silicon build of the newest release even when it is the same version (never an older one): a dialog once per launch ("This is the Intel build of My AI Slaves", Switch and Restart / Later), a warning in the sidebar and on Settings with "Switch to Apple Silicon", or "Get it on GitHub" when it can't install from the app.

#### Scenario: Same version, wrong chip
- **GIVEN** v0.1.94 x64 runs under Rosetta and v0.1.94 is the newest release
- **WHEN** the check finishes
- **THEN** the Apple Silicon v0.1.94 is offered and the dialog asks to switch once

#### Scenario: Native build
- **WHEN** the arm64 build runs on Apple Silicon
- **THEN** no Rosetta notice is shown and the same version is never offered

### Requirement: Installing asks first and resumes running tasks
The system SHALL confirm before updating: the page's "Update and restart" confirmation SHALL name how many running tasks stop and run again once the app is back, while the menu's "Update Now" and the Rosetta "Switch and Restart" dialogs SHALL say that running tasks stop and start again without a count. It SHALL then quit the app with running tasks recorded to run again on the next start, and SHALL only install in the packaged app ("Updates install only in the packaged app.").

#### Scenario: Update with a task running
- **GIVEN** one task is running
- **WHEN** the user confirms "Update and restart"
- **THEN** the task stops, the update installs, and the task runs again once the updated app has started

#### Scenario: Confirmation from the page
- **GIVEN** two tasks are running
- **WHEN** the user clicks the sidebar's "Update to v<x>"
- **THEN** the confirmation says two running tasks will stop and run again

#### Scenario: Confirmation from the menu
- **WHEN** the user picks "Update Now" in the menu's update dialog
- **THEN** the dialog says running tasks stop and run again, without a count

### Requirement: Menu check answers in a dialog
The system SHALL answer the menu's "Check for Updates…" in a dialog: "My AI Slaves <v> is available" with Update Now / Later when an update can install, the same title with Open Release Page / Later when it can only be downloaded by hand, the Rosetta switch dialog when the Intel build runs on Apple Silicon, "You're up to date" with the running version when nothing is newer, and "Couldn't check for updates" with the reason when the check fails.

#### Scenario: Nothing newer
- **WHEN** the user picks "Check for Updates…" and the running version is the newest
- **THEN** a dialog says "You're up to date" and "My AI Slaves <version> is the latest version."

#### Scenario: Check fails
- **WHEN** the check fails, for example offline
- **THEN** a "Couldn't check for updates" dialog shows the error

#### Scenario: Manual-only release
- **WHEN** the newest release can't be installed from the app
- **THEN** the dialog offers "Open Release Page", which opens it in the browser

### Requirement: Installing on macOS
The system SHALL install a macOS update after the old app has quit, replacing the app bundle in place so that a failed install leaves the old app working, without the quarantine flag that makes Gatekeeper block it, and SHALL then reopen the app as the user; a copy running from the DMG or App Translocation SHALL install into `/Applications`, an unwritable folder SHALL ask for an administrator password, and only if that fails SHALL the DMG open in Finder.

#### Scenario: App in /Applications
- **WHEN** the update installs on a Mac
- **THEN** `/Applications/My AI Slaves.app` is replaced and reopened, and the DMG is deleted

#### Scenario: Running from the mounted DMG
- **WHEN** the running copy is under `/Volumes/`
- **THEN** the update installs into `/Applications/My AI Slaves.app`

#### Scenario: Admin password cancelled
- **WHEN** the swap needs an administrator password and the user cancels
- **THEN** the old app reopens and the DMG opens in Finder

### Requirement: Installing on Windows
The system SHALL install a Windows update by running the NSIS installer silently (`/S`) after the old app quits, and the installer SHALL open the updated app when it finishes.

#### Scenario: Windows update
- **WHEN** the user confirms the update on Windows
- **THEN** the installer runs silently and the updated app opens again

### Requirement: Restart after an update waits for the port
The system SHALL remember that it quit for an update and force-exit after 40 seconds if something keeps the old app alive (longer than the server is given to shut down, see `desktop-app`); an app started within 10 minutes of quitting for an update SHALL keep retrying a taken port for up to 60 seconds instead of reporting it taken.

#### Scenario: New app starts before the old server let go
- **GIVEN** the old server is still stopping its runs on port 3005
- **WHEN** the updated app starts
- **THEN** it waits for the port and opens normally

### Requirement: Old update files cleaned up
The system SHALL delete earlier updates' temp folders 15 seconds after launch, leaving any download in progress.

#### Scenario: Next launch
- **WHEN** the app starts after an update
- **THEN** the previous update's download folder is removed

### Requirement: Update control in the sidebar
The system SHALL show, in the desktop app only, an update control at the bottom of the sidebar: the version with "up to date" / "check failed" / "checking…" and a check button; "Update to v<x>" when one is available; and the download's percentage, then "Restarting to update…".

#### Scenario: Update available
- **WHEN** a newer verified release is found
- **THEN** the sidebar shows "Update to v<x>" above the version row

#### Scenario: Browser tab
- **WHEN** the UI runs in a browser instead of the desktop app
- **THEN** no update control is shown
