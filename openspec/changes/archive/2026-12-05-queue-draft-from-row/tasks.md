# Tasks

## 1. Server

- [x] 1.1 Add `QueueService.queueDraft(id)` (refuses a non-draft with 409, then `create` with `replacesDraft`) and `POST /api/tasks/:id/queue`; verify with a queue-service test (queued at the back with the draft's content and source, non-draft refused)

## 2. Web

- [x] 2.1 Add `api.queueDraft` and a Queue button on a draft's row in `queue-list.tsx` (not on the draft loaded in the composer); verify `npm run typecheck` and `npm run lint`
