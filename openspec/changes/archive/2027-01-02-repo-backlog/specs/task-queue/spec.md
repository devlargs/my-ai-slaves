## ADDED Requirements

### Requirement: Adding a draft to the backlog from its row
A draft's queue row SHALL offer "Add to backlog", which moves the draft to its repo's backlog (`repo-backlog`). The draft loaded in the composer and a draft with no repository SHALL NOT offer it.

#### Scenario: Adding a draft to the backlog
- **WHEN** you press "Add to backlog" on a draft's row
- **THEN** the row leaves the queue and the draft is in its repo's Backlogs tab

#### Scenario: The loaded draft
- **GIVEN** a draft is loaded into the composer
- **THEN** its row offers no "Add to backlog" button
