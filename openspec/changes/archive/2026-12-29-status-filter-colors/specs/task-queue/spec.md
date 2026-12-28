# Task queue

## ADDED Requirements

### Requirement: Status colours in the Status filter
Each status in the Status dropdown SHALL show a dot and its name in the colour of that status's badge in the list. Pinned, which is not a status, SHALL be neutral; Pending's dot SHALL be hollow, so it differs from Draft's. The closed dropdown SHALL show the dot of every ticked option next to what it says is ticked. All SHALL have no dot. The colour SHALL never be the only sign: the names and counts stay.

#### Scenario: Finding a status by colour
- **GIVEN** the list shows a task with a green "review" badge
- **WHEN** you open the Status dropdown
- **THEN** "Review" has a dot and a name in that same green

#### Scenario: Closed with two statuses ticked
- **WHEN** you tick "Review" and "Interrupted" and close the dropdown
- **THEN** it says 2 are picked and shows a green dot and a red dot

#### Scenario: Nothing ticked
- **WHEN** no status is ticked
- **THEN** the closed dropdown shows no dot
