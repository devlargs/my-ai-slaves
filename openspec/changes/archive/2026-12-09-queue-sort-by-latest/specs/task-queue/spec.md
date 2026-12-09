## ADDED Requirements

### Requirement: Sort the queue by latest
The Queue page's chip row SHALL end with a "Latest" toggle. While it is on, the list SHALL show every task (any status, pinned or not) ordered by the last time you sent something on it (when it was queued, or its latest reply if later), newest first, ties in queue order. Turning Latest on SHALL set the chips back to All; picking a status chip or clicking Latest again SHALL turn it off. Search SHALL still apply. The sort SHALL only change the view and SHALL NOT be remembered.

#### Scenario: Finding the last thing you did
- **GIVEN** task A was queued at 09:00, task B at 10:00, and you replied to A at 11:00
- **WHEN** you click "Latest"
- **THEN** the rows read A, B
- **AND** the stored queue order is unchanged

#### Scenario: Latest ignores the status chip
- **GIVEN** the "Review" chip is picked
- **WHEN** you click "Latest"
- **THEN** tasks of every status are listed, newest first, and the "All" chip shows as pressed

#### Scenario: Picking a chip ends the sort
- **GIVEN** Latest is on
- **WHEN** you click the "Pending" chip
- **THEN** only pending tasks are listed in the grouped order and Latest is off

### Requirement: Clear the queue filter
While a status chip other than All is picked or Latest is on, the chip row SHALL show a "Clear" button; clicking it
SHALL pick All and turn Latest off, leaving the search box as it is.

#### Scenario: Clearing a picked chip
- **GIVEN** the "Interrupted" chip is picked
- **WHEN** you click "Clear"
- **THEN** every task is listed in the grouped order, "All" shows as pressed and "Clear" is gone

## MODIFIED Requirements

### Requirement: Reorder pending tasks by dragging
The system SHALL let you drag pending tasks to reorder them (`PUT /api/tasks/order`); only pending tasks move and every other task keeps its place; a pending task on a hidden repo keeps its place, a shown pending task left out of the new order SHALL be put after the listed ones, and the new order decides which pending task runs next. Dragging SHALL be off while a search or status filter is active or the list is sorted by Latest. A failed save SHALL put the list back as it was.

#### Scenario: Moving a pending task up
- **WHEN** you drag the third pending task above the first
- **THEN** it is the next pending task the scheduler considers

#### Scenario: A pending task left out
- **WHEN** the order sent lists pending tasks B and A but not shown pending task C
- **THEN** the pending tasks run in the order B, A, C

#### Scenario: Dragging while searching
- **WHEN** the search box holds text or a status chip other than All is picked
- **THEN** no row has a drag handle that moves it

#### Scenario: Dragging while sorted by Latest
- **WHEN** Latest is on
- **THEN** no row has a drag handle that moves it
