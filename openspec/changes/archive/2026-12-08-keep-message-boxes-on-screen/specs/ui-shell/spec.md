## ADDED Requirements

### Requirement: Message boxes stay on screen in short windows
However short the window, on macOS and Windows alike, the Queue page SHALL keep the composer inside the queue panel and, when a task view offers a reply box, keep the reply box at the bottom of the task pane, both with their send buttons reachable. The task list SHALL give up its height before the composer does, and the composer SHALL then scroll inside itself. On wide windows the task's title, tabs and message SHALL scroll inside the pane above the reply box, which SHALL NOT shrink; on narrow windows the pane scrolls as one page with the reply box kept at its bottom. Below 640 px of window height both message boxes SHALL start smaller.

#### Scenario: A short wide window
- **WHEN** the window is 1400 px wide and 400 px tall and a needs-review task is open
- **THEN** the composer with its Queue button shows at the bottom of the queue panel and the reply box with its Reply button shows at the bottom of the task pane
