## MODIFIED Requirements

### Requirement: Restart after an update waits for the port
The system SHALL remember that it quit for an update and force-exit after 40 seconds if something keeps the old app alive (longer than the server is given to shut down, see `desktop-app`); an app started within 10 minutes of quitting for an update SHALL keep retrying a taken port for up to 60 seconds instead of reporting it taken.

#### Scenario: New app starts before the old server let go
- **GIVEN** the old server is still stopping its runs on port 3005
- **WHEN** the updated app starts
- **THEN** it waits for the port and opens normally
