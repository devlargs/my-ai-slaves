## ADDED Requirements

### Requirement: Wake from sleep passed to the server
When the computer wakes from sleep, the desktop app SHALL tell its server process at once (on macOS and Windows), so the server can confirm which machine is active before it starts anything (see `active-machine`, "Reconnect on wake").

#### Scenario: Lid opened
- **WHEN** the Mac wakes from sleep with the desktop app running
- **THEN** the server is told about the wake within a second and reconnects to Firebase if signed in
