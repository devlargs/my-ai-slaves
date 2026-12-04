# Spec Delta

## Purpose

The app's chrome around every page: navigation, the sidebar's live counts, theme, narrow-window layout, the live
connection to the server, notifications, and the rules that keep the app cheap while idle or in the background.

## ADDED Requirements

### Requirement: Sidebar navigation
The sidebar SHALL list, in this order: Queue, Repos, Prompts, Settings, Account, History, Statistics, Running Scripts, each a `#/<route>` link marked as current when open. An unknown or empty hash SHALL open Queue. A hash may carry a query (`#/repos?repo=x`) that opens a page at one item.

#### Scenario: Unknown route
- **WHEN** the user opens `http://localhost:3005/#/nowhere`
- **THEN** the Queue page is shown and Queue is marked current

### Requirement: Sidebar counts
The Queue item SHALL show the number of tasks in the queue (amber while any waits for review, with a tooltip saying how many) and, while tasks run, a coral running count with a live dot; nothing when the queue is empty. The Running Scripts item SHALL show the number of repo scripts running, only when there are any.

#### Scenario: Running and review tasks
- **WHEN** the queue has 5 tasks, 1 running and 2 needing review
- **THEN** the Queue item shows a running badge "1" and an amber "5" titled "5 in the queue · 2 waiting for review"

#### Scenario: No scripts
- **WHEN** no repo script is running
- **THEN** the Running Scripts item shows no count

### Requirement: Sidebar header and footer
The sidebar SHALL show the app mark and name, "Reconnecting…" only while the live connection is down, and the cloud sync state (owned by cloud-sync). Its footer SHALL hold "Enable notifications" (only while the browser has not been asked), the desktop update control (owned by desktop-updater) and the Appearance switch. On wide windows the sidebar SHALL be resizable (180 to 400 px, remembered per browser).

#### Scenario: Connection lost
- **WHEN** the WebSocket closes
- **THEN** the sidebar shows a red dot and "Reconnecting…" until it reconnects

### Requirement: Appearance
The Appearance switch SHALL offer System, Light and Dark, remembered per browser or desktop window (`slaves.theme` in localStorage). System SHALL follow the OS appearance as it changes; a change in another tab SHALL apply here. The theme SHALL be applied before the first paint by `/theme-init.js`, so a dark pick never flashes light.

#### Scenario: Dark pick on reload
- **WHEN** the user picked Dark and reloads
- **THEN** the page is dark from the first paint

#### Scenario: Following the OS
- **WHEN** the pick is System and the OS switches to dark mode
- **THEN** the app switches to dark without a reload

### Requirement: Page errors stay in the page
A page that fails to draw SHALL show "This page couldn't be shown" with the error and a Try again button, while the sidebar and other pages keep working. Switching pages SHALL render the new page in the background so typing and clicks are not blocked.

#### Scenario: A page throws
- **WHEN** the Stats page throws while drawing
- **THEN** the Stats area shows the error card and the sidebar still navigates to other pages

### Requirement: Narrow windows from 320px
Every page SHALL work from 320 px wide. Below 1024 px (`lg`) the sidebar SHALL be a drawer behind the menu button of a 48 px top bar showing the mark, page name, queue counts, compact sync state and a red dot while reconnecting; picking a page, Escape, the scrim or widening the window closes it.

#### Scenario: Phone-width window
- **WHEN** the window is 375 px wide
- **THEN** the top bar is shown, the sidebar is hidden, and the menu button opens it as a drawer

### Requirement: One pane at a time on narrow two-pane pages
Below 1024 px, Queue and History SHALL show the list first and, when an item is opened, only its detail with a back bar ("← Queue" / "← History"); the commit graph SHALL swap its panes with Branches / Graph / Details tabs. Rows of actions SHALL wrap as a group and their labels SHALL NOT wrap. Nothing scrolls sideways except wide data (statistics table, diffs, graph toolbar).

#### Scenario: Opening a task on a narrow window
- **WHEN** the window is 400 px wide and the user taps a queue row
- **THEN** the list is hidden and the task detail shows with a "Queue" back button that returns to the list

### Requirement: Live connection
The page SHALL hold one WebSocket to `/ws`, subscribe to `queue`, `accounts` and `cloud` on every connect, and re-send every open subscription after reconnecting. On close it SHALL retry with growing delays (1 s doubling to at most 10 s). After the third failure it SHALL check `/api/session`; a 401 shows "Can't reach the server".

#### Scenario: Server restart
- **WHEN** the server restarts while a task's live output is open
- **THEN** the page reconnects and receives the queue and that task's replay again

#### Scenario: Closed subscription not renewed
- **WHEN** the server sent `task.closed` for a task
- **THEN** the page does not ask for that task again on reconnect

### Requirement: Active window reporting
The page SHALL treat its window as active only while it is visible and focused, and SHALL send `{type: "window", active}` on connect and whenever that changes. The server SHALL consider the app active while any connected window is; becoming active re-reads the queue and activity from disk.

#### Scenario: Switching apps
- **WHEN** the user switches from the app to another application
- **THEN** the page sends `window` with `active: false`

### Requirement: No looping animation while idle or inactive
The app SHALL NOT run a looping animation unless something is running (a task, or a repo script). Pulsing dots, the streaming caret and running spinners SHALL stand still while the window is not active; spinners waiting on an action the user started (a login, a button) keep spinning. With reduced motion, animations SHALL run once.

#### Scenario: App in the background
- **WHEN** a task runs and the user switches to another app
- **THEN** the live dot and running spinners stop animating until the window is active again

#### Scenario: Idle app
- **WHEN** nothing runs and the Queue page is open
- **THEN** no element animates and the page makes no periodic request

#### Scenario: Periodic refresh only while shown
- **WHEN** the Repos page is open (it refreshes repo reachability every 30 s) and the window is hidden
- **THEN** the refresh is skipped until the window is shown again

### Requirement: Live output refresh rate
Live output arriving over the socket SHALL be applied at most 10 times a second while the window is active and once a second while it is not; on becoming active, anything waiting SHALL be shown at once.

#### Scenario: Background window
- **WHEN** the window is inactive and a running task streams 50 events a second
- **THEN** the page redraws the output about once a second

### Requirement: Raw CLI lines only for an open Raw output view
The server SHALL send a run's raw CLI lines only to a page that has that task's Raw output view open (the `task-raw` topic); closing the view SHALL stop them and drop them from memory.

#### Scenario: Raw view closed
- **WHEN** a task runs and nobody has its Raw output view open
- **THEN** no `task.raw` message is sent

### Requirement: Long lists draw lazily
Long lists SHALL draw only what is near view: live output shows the most recent rows with "show earlier" steps, a diff draws each file when it nears view, and an activity log longer than 300 entries shows its first and last 100 until expanded.

#### Scenario: Large diff
- **WHEN** a task's diff has 300 files
- **THEN** only files within about 800 px of the visible area are drawn

### Requirement: Task notifications
When a task needs review or fails, the server SHALL send `notify` ("Task ready for review" with the title, or "Task failed" with the title and up to 140 characters of the reason) to every page subscribed to the queue; the page SHALL show a system notification when permission was granted. The desktop app's own notifications are the desktop-app capability's.

#### Scenario: Permission granted
- **WHEN** notifications are allowed and a task finishes its run
- **THEN** a "Task ready for review" notification shows the task title

#### Scenario: Permission not asked yet
- **WHEN** the browser has not been asked for notification permission
- **THEN** the sidebar footer shows "Enable notifications", which asks once and then disappears
