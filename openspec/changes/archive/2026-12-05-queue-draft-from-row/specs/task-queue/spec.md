## ADDED Requirements

### Requirement: Queueing a draft from its row
A draft's queue row SHALL offer a Queue button that queues the draft as it was saved, the same as loading it into the composer and pressing Queue (same checks, same result, as `Saving or queueing a loaded draft replaces it` defines), without opening it. The draft loaded in the composer SHALL NOT offer it: the composer's own Queue sends it with any unsaved edits. Queueing a task that is not a draft SHALL be refused with 409.

#### Scenario: Queueing a draft from its row
- **GIVEN** a draft in the queue
- **WHEN** you press the Queue button on its row
- **THEN** the draft is gone and one pending task with the draft's message, repos, prompts, files, account, model, effort, mode and issue source is at the back of the queue

#### Scenario: The loaded draft has no row button
- **GIVEN** a draft is loaded into the composer
- **THEN** its row offers no Queue button

#### Scenario: Queueing a task that isn't a draft
- **WHEN** `POST /api/tasks/:id/queue` names a pending task
- **THEN** it answers 409 "… is not a draft." and nothing changes
