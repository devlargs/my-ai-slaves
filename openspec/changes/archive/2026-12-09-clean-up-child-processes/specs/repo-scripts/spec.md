## MODIFIED Requirements

### Requirement: Stop a script
Stop SHALL end the script and everything it started: on macOS/Linux by signalling its process group with INT, then TERM after 3 seconds and KILL after 8; on Windows by ending the whole process tree at once, with no gentler signal first; on an SSH host by signalling the remote process tree. On macOS a run SHALL stay running while anything it started is still in its process group, even after the script's own process has exited, so Stop still reaches it. The run SHALL then show stopped.

#### Scenario: Dev server started by the script
- **WHEN** the user stops `npm run dev` which started a dev server child process
- **THEN** the dev server process ends too and the run shows stopped

#### Scenario: Script exited, dev server still running
- **WHEN** on macOS a script's own process exits while a server it started keeps running
- **THEN** the run still shows running, and Stop ends that server and shows the run stopped
