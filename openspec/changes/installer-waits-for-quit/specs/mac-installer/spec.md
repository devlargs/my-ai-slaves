## MODIFIED Requirements

### Requirement: Safe install into /Applications
The installer SHALL quit a running copy of the app first, waiting up to 40 seconds (longer than the app gives its server to stop, see `desktop-app`), replace the app so that a failed step leaves the old app as it was, SHALL retry with `sudo` (an administrator password) when the folder isn't writable and then make the app the user's, and SHALL open the installed app (unless the old copy is still running) and clean up the download and mount.

#### Scenario: Update over an installed copy
- **GIVEN** an older `My AI Slaves.app` is in `/Applications` and running
- **WHEN** the installer runs
- **THEN** the old app is quit, replaced by the new one, and the new one is opened

#### Scenario: Old app still stopping its tasks
- **GIVEN** the running app takes 30 seconds to quit because its tasks are stopping
- **WHEN** the installer runs
- **THEN** it says it is waiting, replaces the app once the old one has quit, and opens the new one

#### Scenario: Old app doesn't quit
- **WHEN** the running app is still running 40 seconds after being asked to quit
- **THEN** the new app is installed but not opened, and the script says to open it once the old one has quit

#### Scenario: Copy fails
- **WHEN** copying or moving the new app fails, even with sudo
- **THEN** the old app is left as it was and the script says so

#### Scenario: Non-admin account
- **WHEN** this user can't write `/Applications`
- **THEN** the script asks for an administrator password and installs with sudo, owned by the user
