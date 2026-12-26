## MODIFIED Requirements

### Requirement: Status chips
Under the search box the Queue page SHALL show chips All, Pinned, Running, Pending, Review, Interrupted and Draft, each with its count; picking a status chip SHALL show only tasks with that status, picking Pinned SHALL show only pinned tasks (whatever their status), a second click on the picked chip SHALL go back to All, and the pick SHALL NOT be remembered. Search and chip SHALL combine. With nothing in the picked chip the list SHALL say "No task has this status."

#### Scenario: Picking Review
- **WHEN** you click the "Review" chip
- **THEN** only needs-review tasks that aren't pinned are listed and the chip shows as pressed
- **AND** clicking it again lists every task

#### Scenario: Picking Pinned
- **GIVEN** two pinned needs-review tasks and one needs-review task that isn't pinned
- **WHEN** you click the "Pinned" chip, which shows 2
- **THEN** only the two pinned tasks are listed

## ADDED Requirements

### Requirement: The Review chip leaves out pinned tasks
The Review chip SHALL list and count only needs-review tasks that aren't pinned. A pinned task SHALL keep its status and badge, and stay listed under All and Pinned.

#### Scenario: A pinned task under Review
- **GIVEN** two pinned needs-review tasks and one needs-review task that isn't pinned
- **WHEN** you click the "Review" chip, which shows 1
- **THEN** only the task that isn't pinned is listed
- **AND** the pinned ones keep their "review" status badge under All and Pinned
