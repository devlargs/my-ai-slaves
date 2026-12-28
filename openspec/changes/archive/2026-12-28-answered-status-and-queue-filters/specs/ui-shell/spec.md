## MODIFIED Requirements

### Requirement: Sidebar counts
The Queue item SHALL show the number of tasks in the queue (light green while any waits for review, with a tooltip saying how many wait for review and how many are answered, `task-review` › Answered tasks) and, while tasks run, a coral running count with a live dot; nothing when the queue is empty. The Running Scripts item's count is specified in `repo-scripts` › "Sidebar count".

#### Scenario: Running and review tasks
- **WHEN** the queue has 5 tasks, 1 running and 2 needing review
- **THEN** the Queue item shows a running badge "1" and a light green "5" titled "5 in the queue · 2 waiting for review"

#### Scenario: Only answered tasks
- **WHEN** the queue has 3 tasks, 1 of them answered and none needing review
- **THEN** the "3" is not green and is titled "3 in the queue · 1 answered"

### Requirement: Task notifications
When a task needs review or fails, the server SHALL send a notification ("Task ready for review" with the title, "Task answered" with the title for an answered one, or "Task failed" with the title and up to 140 characters of the reason) to every page that follows the queue; the page SHALL show a system notification when permission was granted. The desktop app's own notifications are the desktop-app capability's.

#### Scenario: Permission granted
- **WHEN** notifications are allowed and a task finishes its run
- **THEN** a "Task ready for review" notification shows the task title

#### Scenario: Permission not asked yet
- **WHEN** the browser has not been asked for notification permission
- **THEN** the sidebar footer shows "Enable notifications", which asks once and then disappears

#### Scenario: A question is answered
- **WHEN** an Ask or Plan task finishes its run
- **THEN** the notification reads "Task answered" with the task title
