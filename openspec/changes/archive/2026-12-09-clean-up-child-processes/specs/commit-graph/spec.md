## ADDED Requirements

### Requirement: Outside-change re-reads wait for an active window
While the window is not active, a re-read caused by a change outside the app (see "Refresh on changes made outside the
app") SHALL wait, and the graph SHALL be read once when the window becomes active again.

#### Scenario: Changes while in the background
- **WHEN** the graph of `app` is open in a window that isn't active and a task's agent commits five times
- **THEN** the graph isn't read until the window is active again, and then once
