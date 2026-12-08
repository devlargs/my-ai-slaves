## 1. Shared
- [x] 1.1 Optional `paused` on `QueueFile`, `PauseQueueRequest`, optional `paused` on `queue.updated`

## 2. Server
- [x] 2.1 QueueService: `setPaused`, `isPaused`; scheduler notes pending tasks and stops runs while paused
- [x] 2.2 A run stopped by the pause goes back to pending (reply keeps its session, a first run starts over)
- [x] 2.3 A task being set up when the queue is paused goes back to pending without starting
- [x] 2.4 Routes `GET/PUT /api/queue/pause`; hub sends `paused`
- [x] 2.5 Tests

## 3. Web
- [x] 3.1 Store keeps `queuePaused`; Pause/Resume queue button in the Queue panel header
