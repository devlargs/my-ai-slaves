## 1. Server

- [x] 1.1 `run-changes.ts`: start and end snapshots outside the repo, the patch between them, pulled commits left out
- [x] 1.2 `diffs/<task>.json` store; `QueueService` records every run, finishes leftovers on startup
- [x] 1.3 `GET /api/tasks/:id/diff?run=N` answers from the recorded runs, else as before
- [x] 1.4 Tests: dirty start, later changes, commits, pull, replies, nothing written to `.git`, SSH

## 2. Web

- [x] 2.1 Prompt picker, header and empty text; utils tests

## 3. Finish

- [x] 3.1 Tests, typecheck and lint pass
