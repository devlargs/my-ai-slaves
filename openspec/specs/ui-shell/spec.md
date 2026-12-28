# ui-shell Specification

## Purpose

The app's chrome around every page: navigation, the sidebar's live counts, theme, narrow-window layout, the live
connection to the server, notifications, and the rules that keep the app cheap while idle or in the background.

## Requirements

### Requirement: Sidebar navigation
The sidebar SHALL list, in this order: Queue, Repos, Prompts, Settings, Account, History, Statistics, Running Scripts, each a `#/<route>` link marked as current when open. An unknown or empty hash SHALL open Queue. A hash may carry a query (`#/repos?repo=x`) that opens a page at one item.

#### Scenario: Unknown route
- **WHEN** the user opens `http://localhost:3005/#/nowhere`
- **THEN** the Queue page is shown and Queue is marked current

### Requirement: Sidebar counts
The Queue item SHALL show the number of tasks in the queue (light green while any waits for review, with a tooltip saying how many wait for review and how many are answered, `task-review` › Answered tasks) and, while tasks run, a coral running count with a live dot; nothing when the queue is empty. The Running Scripts item's count is specified in `repo-scripts` › "Sidebar count".

#### Scenario: Running and review tasks
- **WHEN** the queue has 5 tasks, 1 running and 2 needing review
- **THEN** the Queue item shows a running badge "1" and a light green "5" titled "5 in the queue · 2 waiting for review"

#### Scenario: Only answered tasks
- **WHEN** the queue has 3 tasks, 1 of them answered and none needing review
- **THEN** the "3" is not green and is titled "3 in the queue · 1 answered"

### Requirement: Sidebar header and footer
The sidebar SHALL show the app mark and name, "Reconnecting…" only while the live connection is down, and the cloud sync state (owned by cloud-sync). Its footer SHALL hold "Enable notifications" (only while the browser has not been asked), the desktop update control (owned by desktop-updater) and the Appearance switch. On wide windows the sidebar SHALL be resizable (180 to 400 px, remembered per browser).

#### Scenario: Connection lost
- **WHEN** the WebSocket closes
- **THEN** the sidebar shows a red dot and "Reconnecting…" until it reconnects

### Requirement: Appearance
The Appearance switch SHALL offer System, Light and Dark, remembered per browser or desktop window. System SHALL follow the OS appearance as it changes; a change in another tab SHALL apply here. The theme SHALL be applied before the first paint, so a dark pick never flashes light.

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

### Requirement: Message boxes stay on screen in short windows
However short the window, on macOS and Windows alike, the Queue page SHALL keep the composer inside the queue panel and, when a task view offers a reply box, keep the reply box at the bottom of the task pane, both with their send buttons reachable. The task list SHALL give up its height before the composer does, and the composer SHALL then scroll inside itself. Below 640 px of window height both message boxes SHALL start smaller.

#### Scenario: A short wide window
- **WHEN** the window is 1400 px wide and 400 px tall and a needs-review task is open
- **THEN** the composer with its Queue button shows at the bottom of the queue panel and the reply box with its Reply button shows at the bottom of the task pane

### Requirement: The task pane scrolls above the reply box
On wide windows the task's title, tabs and message SHALL scroll inside the task pane above the reply box, which SHALL NOT shrink. On narrow windows the pane SHALL scroll as one page with the reply box kept at its bottom.

#### Scenario: A long task in a wide window
- **GIVEN** a wide window and an open needs-review task whose message is taller than the pane
- **WHEN** you scroll the task pane
- **THEN** the title, tabs and message scroll while the reply box stays at full size at the bottom

### Requirement: Live connection
The page SHALL hold one live connection to the server (`/ws`), SHALL follow the queue, subscriptions and cloud sync state from the moment it connects, and SHALL renew everything it was following after reconnecting. On close it SHALL retry with growing delays (1 s doubling to at most 10 s). After the third failure it SHALL ask the server whether the session is still valid; a refusal shows "Can't reach the server".

#### Scenario: Server restart
- **WHEN** the server restarts while a task's live output is open
- **THEN** the page reconnects and receives the queue and that task's replay again

#### Scenario: Closed subscription not renewed
- **WHEN** the server closed a task's live view (see `visibility`)
- **THEN** the page does not ask for that task again on reconnect

### Requirement: Every open page sees changes live
Every open page SHALL show changes to the queue (tasks added, reordered, started, ended or edited, from this page, another window, the scheduler or the other computer), to subscriptions (status, limits, order), to a login in progress, and to an open task's status and output as they happen, without a reload or a periodic request.

#### Scenario: Two windows
- **GIVEN** the app is open in two windows
- **WHEN** a task is queued in one
- **THEN** it appears in the other's queue at once

#### Scenario: A subscription hits its limit
- **WHEN** a run marks a subscription limited
- **THEN** every open Settings page shows it as limited without a reload

### Requirement: Active window reporting
The page SHALL treat its window as active only while it is visible and focused, and SHALL tell the server whether it is active on connect and whenever that changes. The server SHALL consider the app active while any connected window is; becoming active re-reads the queue and activity from disk.

#### Scenario: Switching apps
- **WHEN** the user switches from the app to another application
- **THEN** the server is told this window is no longer active

### Requirement: No looping animation while idle or inactive
The app SHALL NOT run a looping animation unless something is running (a task, or a repo script). Pulsing dots and the streaming caret SHALL stand still while the window is not active. Spinners SHALL keep spinning while the window is not active: running spinners (a task's tool call, a running repo script) and spinners waiting on an action the user started (a login, a button).

#### Scenario: App in the background
- **WHEN** a task runs and the user switches to another app
- **THEN** the live dot stops pulsing until the window is active again, and the running spinners keep spinning

#### Scenario: Idle app
- **WHEN** nothing runs and the Queue page is open
- **THEN** no element animates and the page makes no periodic request

#### Scenario: Periodic refresh only while shown
- **WHEN** the Repos page is open (it refreshes repo reachability every 30 s) and the window is hidden or not focused
- **THEN** the refresh is skipped until the window is active again

### Requirement: Reduced motion
When the OS asks for reduced motion, every animation and transition SHALL run once and almost instantly, and the live dot's pulse SHALL be hidden (the dot itself stays).

#### Scenario: Reduced motion
- **WHEN** the OS's reduce-motion setting is on and a task runs
- **THEN** the live dot is shown without its pulse and spinners don't loop

### Requirement: Limited subscription countdown keeps ticking
A limited subscription's countdown badge SHALL update every second while it is shown, also while the window is not active: the one timer allowed in an inactive window. No other badge SHALL keep a timer.

#### Scenario: Window in the background
- **WHEN** a limited subscription's badge is on screen and the window is in the background
- **THEN** its countdown still updates every second

#### Scenario: Nothing limited
- **WHEN** no subscription is limited
- **THEN** no badge keeps a timer

### Requirement: Live output refresh rate
Live output arriving over the socket SHALL be applied at most 10 times a second while the window is active and once a second while it is not; on becoming active, anything waiting SHALL be shown at once.

#### Scenario: Background window
- **WHEN** the window is inactive and a running task streams 50 events a second
- **THEN** the page redraws the output about once a second

### Requirement: Raw CLI lines only for an open Raw output view
The server SHALL send a run's raw CLI lines only to a page that has that task's Raw output view open; closing the view SHALL stop them and drop them from memory.

#### Scenario: Raw view closed
- **WHEN** a task runs and nobody has its Raw output view open
- **THEN** no raw line is sent to any page

### Requirement: Long lists draw lazily
Long lists SHALL draw only what is near view: live output shows the most recent rows with "show earlier" steps, a diff draws each file when it nears view, and an activity log longer than 300 entries shows its first and last 100 until expanded.

#### Scenario: Large diff
- **WHEN** a task's diff has 300 files
- **THEN** only files within about 800 px of the visible area are drawn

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

### Requirement: Links in shown text are clickable
Every web link (starting `http://`, `https://` or `www.`) in text the app shows SHALL be clickable and open in a new
tab (in the desktop app, the default browser), in rendered agent replies and in text shown as is (task messages,
prompts, tool calls and output, raw CLI and script output, commit messages, errors). Trailing sentence punctuation
SHALL NOT be part of a link. Other schemes SHALL stay plain, as SHALL text inside a control that is itself clickable.

#### Scenario: Link closes a bracket
- **WHEN** shown text reads "(docs: https://en.wikipedia.org/wiki/Foo_(bar))"
- **THEN** the link is "https://en.wikipedia.org/wiki/Foo_(bar)" and the last ")" is plain text

#### Scenario: Link in a task message
- **WHEN** a task's message reads "see https://example.com/issue/4."
- **THEN** "https://example.com/issue/4" is a link that opens in a new tab, and the final "." is not part of it

#### Scenario: Link in script output
- **WHEN** a running script prints "Local: http://localhost:5173/"
- **THEN** the URL in the output is clickable

#### Scenario: Other schemes
- **WHEN** shown text contains "javascript:alert(1)"
- **THEN** it is shown as plain text

### Requirement: Page column on wide windows
Single-column pages (Repos, Prompts, Settings, Account, Statistics, Running Scripts) SHALL keep their content centred in a column of at most 896 px below 1536 px wide, at most 1152 px from 1536 px, and at most 1408 px from 1920 px. The Repos grid SHALL show up to 4 tiles a row below 1536 px, 5 from 1536 px and 6 from 1920 px.

#### Scenario: Ultrawide monitor
- **WHEN** the window is 3440 px wide and the Settings page is open
- **THEN** its content is a centred column 1408 px wide

#### Scenario: Repos grid on an ultrawide monitor
- **WHEN** the window is 3440 px wide and the Repos page shows 8 repos in grid view
- **THEN** the first row holds 6 tiles

#### Scenario: Ordinary laptop
- **WHEN** the window is 1440 px wide
- **THEN** pages look as before: an 896 px page column and 4 repo tiles a row

### Requirement: Task output on wide windows
A task's live output with Full view off SHALL be at most 768 px wide below 1536 px and at most 1024 px from 1536 px, and from 1920 px SHALL be centred in the detail pane. Raw output, diffs and the commit graph keep using the whole pane.

#### Scenario: Task output on an ultrawide monitor
- **WHEN** the window is 3440 px wide and a task is open with Full view off
- **THEN** its live output is a column 1024 px wide centred in the detail pane

#### Scenario: Ordinary laptop output
- **WHEN** the window is 1440 px wide and a task is open with Full view off
- **THEN** its live output is a 768 px column at the pane's left, as before

### Requirement: Reply tables stack on narrow windows
Below 768 px (`md`) a table in an agent reply SHALL stack: each row shows as its own block and each cell shows its column heading above its value, so no cell is cut off or needs sideways scrolling. From 768 px up a reply table keeps its grid layout.

#### Scenario: A reply table on a phone
- **WHEN** the window is 375 px wide and a task's summary contains a table with four columns
- **THEN** each row is shown as a block with the column headings above the values, and nothing in the table needs sideways scrolling

#### Scenario: A reply table on a wide window
- **WHEN** the window is 1024 px wide and a task's summary contains a table
- **THEN** the table is drawn as a grid with its headings across the top

### Requirement: Sound when the queue is done
When a task finishes or fails and the queue then has no pending or running task, the page SHALL play one short chime, whether or not its window is the active one and whether or not system notifications are allowed. Drafts, interrupted tasks and tasks waiting for review SHALL NOT count as left to do.

#### Scenario: Last task finishes
- **GIVEN** one task is running and none is pending
- **WHEN** it finishes and is ready for review
- **THEN** the chime plays once

#### Scenario: Last task fails
- **GIVEN** one task is running and none is pending
- **WHEN** it fails
- **THEN** the chime plays once

#### Scenario: More tasks to do
- **WHEN** a task finishes while another is pending or running
- **THEN** no sound plays

#### Scenario: Queue emptied by hand
- **WHEN** the user discards the last pending task or pauses the queue
- **THEN** no sound plays

### Requirement: The queue sound plays once and only when allowed
Tasks finishing together, and several tabs of one browser, SHALL give one chime. The page SHALL stay silent, with no error, while the browser does not let it play sound (it has not been clicked or typed in since it loaded).

#### Scenario: Two tabs open
- **WHEN** the last task finishes while the app is open in two tabs of the same browser
- **THEN** the chime is heard once

#### Scenario: Browser tab not used yet
- **WHEN** the last task finishes in a browser tab nobody has clicked or typed in since it loaded
- **THEN** no sound plays and no error is shown
