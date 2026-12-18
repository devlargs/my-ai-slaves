## 1. Shared

- [x] 1.1 `Task.askContinue` and `Task.paused` (optional, no defaults); `PauseTaskRequest`

## 2. Server

- [x] 2.1 Per-run long-run timer (`longRunMs`, default 20 min): sets `askContinue`, notifies, cleared on run end and at startup
- [x] 2.2 `keepRunning(id)` clears the question and re-arms the timer
- [x] 2.3 `setTaskPaused(id, paused)`: stops a running task like the queue pause, keeps it pending and skipped with "Paused by you. Resume it to run it again."; resume clears it
- [x] 2.4 Routes `POST /api/tasks/:id/keep-running`, `POST /api/tasks/:id/pause`
- [x] 2.5 Tests in `queue-service.test.ts`

## 3. Web

- [x] 3.1 api calls; long-run question panel in the task view (Keep running / Pause and run next)
- [x] 3.2 Resume in the task view and the queue row for a paused task
