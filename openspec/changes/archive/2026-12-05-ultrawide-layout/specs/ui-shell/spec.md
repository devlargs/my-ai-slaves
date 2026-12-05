## ADDED Requirements

### Requirement: Page column on wide windows
Single-column pages (Repos, Prompts, Settings, Account, Statistics, Running Scripts) SHALL keep their content centred in a column of at most 896 px below 1536 px wide, at most 1152 px from 1536 px, and at most 1408 px from 1920 px. The Repos grid SHALL show up to 4 tiles a row below 1536 px, 5 from 1536 px and 6 from 1920 px.

#### Scenario: Ultrawide monitor
- **WHEN** the window is 3440 px wide and the Settings page is open
- **THEN** its content is a centred column 1408 px wide

#### Scenario: Repos grid on an ultrawide monitor
- **WHEN** the window is 3440 px wide and the Repos page shows 8 repos in grid view
- **THEN** the first row holds 6 tiles

#### Scenario: Ordinary laptop
- **WHEN** the window is 1440 px wide
- **THEN** pages look as before: an 896 px page column and 4 repo tiles a row

### Requirement: Task output on wide windows
A task's live output with Full view off SHALL be at most 768 px wide below 1536 px and at most 1024 px from 1536 px, and from 1920 px SHALL be centred in the detail pane. Raw output, diffs and the commit graph keep using the whole pane.

#### Scenario: Task output on an ultrawide monitor
- **WHEN** the window is 3440 px wide and a task is open with Full view off
- **THEN** its live output is a column 1024 px wide centred in the detail pane

#### Scenario: Ordinary laptop output
- **WHEN** the window is 1440 px wide and a task is open with Full view off
- **THEN** its live output is a 768 px column at the pane's left, as before
