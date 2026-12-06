## MODIFIED Requirements

### Requirement: Sidebar counts
The Queue item SHALL show the number of tasks in the queue (light green while any waits for review, with a tooltip saying how many) and, while tasks run, a coral running count with a live dot; nothing when the queue is empty. The Running Scripts item's count is specified in `repo-scripts` › "Sidebar count".

#### Scenario: Running and review tasks
- **WHEN** the queue has 5 tasks, 1 running and 2 needing review
- **THEN** the Queue item shows a running badge "1" and a light green "5" titled "5 in the queue · 2 waiting for review"
