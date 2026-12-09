## ADDED Requirements

### Requirement: Reply tables stack on narrow windows
Below 768 px (`md`) a table in an agent reply SHALL stack: each row shows as its own block and each cell shows its column heading above its value, so no cell is cut off or needs sideways scrolling. From 768 px up a reply table keeps its grid layout.

#### Scenario: A reply table on a phone
- **WHEN** the window is 375 px wide and a task's summary contains a table with four columns
- **THEN** each row is shown as a block with the column headings above the values, and nothing in the table needs sideways scrolling

#### Scenario: A reply table on a wide window
- **WHEN** the window is 1024 px wide and a task's summary contains a table
- **THEN** the table is drawn as a grid with its headings across the top
