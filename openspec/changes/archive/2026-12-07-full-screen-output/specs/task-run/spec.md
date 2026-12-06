## ADDED Requirements

### Requirement: Full-screen output
The system SHALL offer a "Full screen" button on a task's output (in the task detail and in History) that shows the output filling the window, still streaming, with its "Full view" and "Raw output" switches. An "Exit full screen" button there or Esc SHALL return to the normal pane. Full screen SHALL not be remembered across tasks or reloads.

#### Scenario: Open full screen
- **WHEN** the user clicks "Full screen" on a task's output
- **THEN** the output fills the window and the scroll stays where the user was reading

#### Scenario: Output keeps streaming
- **WHEN** the output is full screen and the task is running
- **THEN** new replies and tool calls appear in it as they do in the pane

#### Scenario: Exit with Esc
- **WHEN** the output is full screen and the user presses Esc
- **THEN** the output returns to the detail pane

#### Scenario: Not remembered
- **WHEN** the user leaves a task's output full screen and opens another task
- **THEN** the other task's output shows in the normal pane
