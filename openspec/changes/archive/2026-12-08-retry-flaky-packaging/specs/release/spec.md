## MODIFIED Requirements

### Requirement: Installers built per platform
The CI SHALL build, on a macOS Intel runner, one DMG per CPU named `My-AI-Slaves-arm64.dmg` and `My-AI-Slaves-x64.dmg`, and on Windows an x64 NSIS installer named `My-AI-Slaves-Setup.exe`, with build jobs holding only a read-only token and no stored credentials. A failed packaging step SHALL be tried again, up to 3 attempts in all, before the build fails; on macOS, Spotlight indexing is turned off first and any DMG volume a failed attempt left mounted is detached before the next one.

#### Scenario: Build artifacts
- **WHEN** the build jobs finish
- **THEN** exactly those three installers are produced, and a missing one fails the run

#### Scenario: DMG volume busy
- **WHEN** packaging fails because `hdiutil` can't eject the DMG volume ("Resource busy")
- **THEN** the packaging runs again, and the build fails only after the third failed attempt
