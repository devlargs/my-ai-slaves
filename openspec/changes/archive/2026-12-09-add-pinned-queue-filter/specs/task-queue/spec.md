## MODIFIED Requirements

### Requirement: Status chips
Under the search box the Queue page SHALL show chips All, Pinned, Running, Pending, Review, Interrupted and Draft, each with its count; picking a status chip SHALL show only tasks with that status, picking Pinned SHALL show only pinned tasks (whatever their status), a second click on the picked chip SHALL go back to All, and the pick SHALL NOT be remembered. Search and chip SHALL combine. With nothing in the picked chip the list SHALL say "No task has this status."

#### Scenario: Picking Review
- **WHEN** you click the "Review" chip
- **THEN** only needs-review tasks are listed and the chip shows as pressed
- **AND** clicking it again lists every task

#### Scenario: Picking Pinned
- **GIVEN** two pinned needs-review tasks and one needs-review task that isn't pinned
- **WHEN** you click the "Pinned" chip, which shows 2
- **THEN** only the two pinned tasks are listed
