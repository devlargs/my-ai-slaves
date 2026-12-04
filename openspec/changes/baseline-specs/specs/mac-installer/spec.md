# Spec Delta

## Purpose

The `curl … | bash` macOS installer: installs or updates the desktop app from the latest release's DMG for this Mac's
chip, checksum-checked, without the Gatekeeper "Not Opened" dialog an unnotarized browser download gets.

## ADDED Requirements

### Requirement: Served from the release, never from main
The installer SHALL be run as `curl -fsSL https://github.com/devlargs/my-ai-slaves/releases/latest/download/install-mac.sh | bash`, the copy attached to the latest release from that release's own commit, and the README SHALL NOT point at a copy on main (`raw.githubusercontent.com`).

#### Scenario: Change on main not yet released
- **GIVEN** `scripts/install-mac.sh` changed on main but no release has shipped it
- **WHEN** a user runs the README's command
- **THEN** they run the latest release's copy, not main's

### Requirement: Whole script read before anything runs
The installer SHALL do all its work in a function called on its last line, so that with `curl | bash` bash has read the whole script before any command runs.

#### Scenario: Interrupted download of the script
- **WHEN** the connection drops while bash reads the script
- **THEN** no command of a partial script runs

### Requirement: macOS only
The installer SHALL refuse to run anywhere but macOS, with "this installer is for macOS (on Windows, run My-AI-Slaves-Setup.exe)".

#### Scenario: Run on Linux
- **WHEN** the script runs where `uname -s` isn't Darwin
- **THEN** it exits with that error and installs nothing

### Requirement: DMG for this Mac's chip
The installer SHALL download `My-AI-Slaves-arm64.dmg` on Apple Silicon (by `hw.optional.arm64`, so also when the shell runs under Rosetta) and `My-AI-Slaves-x64.dmg` on Intel, from the latest release, matching the DMG names the release packaging produces.

#### Scenario: Apple Silicon Mac in a Rosetta terminal
- **WHEN** the script runs in a terminal translated by Rosetta on Apple Silicon
- **THEN** it downloads `My-AI-Slaves-arm64.dmg`

#### Scenario: Release without the DMG
- **WHEN** the latest release has no DMG for this chip
- **THEN** it fails with "the latest release has no My-AI-Slaves-<arch>.dmg"

### Requirement: sha256 checked before installing
The installer SHALL check the downloaded DMG against the sha256 digest GitHub publishes for the asset, SHALL refuse a release with no digest ("GitHub published no sha256 … so it can't be checked"), and on a mismatch SHALL stop with "sha256 mismatch …; nothing was installed".

#### Scenario: Tampered download
- **WHEN** the downloaded DMG's sha256 differs from GitHub's digest
- **THEN** the script stops and `/Applications` is unchanged

### Requirement: No quarantine flag
The installer SHALL download with curl, which adds no `com.apple.quarantine` flag, and SHALL also remove that flag from the installed app, so the unnotarized app opens without Gatekeeper's "Not Opened" dialog.

#### Scenario: First open after install
- **WHEN** the installed app is opened
- **THEN** macOS does not show '"My AI Slaves" Not Opened'

### Requirement: Safe install into /Applications
The installer SHALL quit a running copy of the app first (waiting up to 20 seconds), copy the app from the mounted DMG next to the old one and swap it in, putting the old app back if any step fails, SHALL retry with `sudo` (an administrator password) when the folder isn't writable and then make the app the user's, and SHALL open the installed app and clean up the download and mount.

#### Scenario: Update over an installed copy
- **GIVEN** an older `My AI Slaves.app` is in `/Applications` and running
- **WHEN** the installer runs
- **THEN** the old app is quit, replaced by the new one, and the new one is opened

#### Scenario: Copy fails
- **WHEN** copying or moving the new app fails, even with sudo
- **THEN** the old app is left as it was and the script says so

#### Scenario: Non-admin account
- **WHEN** this user can't write `/Applications`
- **THEN** the script asks for an administrator password and installs with sudo, owned by the user

### Requirement: Test install location
The installer SHALL install into `MY_AI_SLAVES_INSTALL_DIR` instead of `/Applications` when it is set, and then SHALL neither quit a running app nor open the installed one.

#### Scenario: Install to a scratch folder
- **WHEN** `MY_AI_SLAVES_INSTALL_DIR=/tmp/apps` is set
- **THEN** the app is installed to `/tmp/apps/My AI Slaves.app`, a running app is left alone and nothing is opened
