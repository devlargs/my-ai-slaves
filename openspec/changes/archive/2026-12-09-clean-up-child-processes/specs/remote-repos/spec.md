## MODIFIED Requirements

### Requirement: Cancel stops the run on the server
The system SHALL have every remote CLI run print its process id first, SHALL stop a cancelled remote run by sending the signal on the server to that process and every process under it (INT, then harder signals), and SHALL wait for the id before signalling when cancel comes before it is known.

#### Scenario: Cancel a slow remote run
- **WHEN** the user cancels a task running on `dev`
- **THEN** the CLI process on `dev` is signalled and the task becomes interrupted within seconds
- **AND** the repo's checkout is unchanged

#### Scenario: Something the agent started on the server
- **WHEN** the agent started a background process on `dev` and the user cancels the task
- **THEN** that process is signalled along with the CLI
