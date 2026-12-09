## MODIFIED Requirements

### Requirement: No looping animation while idle or inactive
The app SHALL NOT run a looping animation unless something is running (a task, or a repo script). Pulsing dots and the streaming caret SHALL stand still while the window is not active. Spinners SHALL keep spinning while the window is not active: running spinners (a task's tool call, a running repo script) and spinners waiting on an action the user started (a login, a button).

#### Scenario: App in the background
- **WHEN** a task runs and the user switches to another app
- **THEN** the live dot stops pulsing until the window is active again, and the running spinners keep spinning

#### Scenario: Idle app
- **WHEN** nothing runs and the Queue page is open
- **THEN** no element animates and the page makes no periodic request

#### Scenario: Periodic refresh only while shown
- **WHEN** the Repos page is open (it refreshes repo reachability every 30 s) and the window is hidden or not focused
- **THEN** the refresh is skipped until the window is active again
