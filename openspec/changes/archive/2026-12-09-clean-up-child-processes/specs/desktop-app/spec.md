## MODIFIED Requirements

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
