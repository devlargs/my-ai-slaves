# Tasks

## 1. Data and server

- [x] 1.1 Add optional `pinned` to `Task` and a `PinTaskRequest` body in `packages/shared`; verify with `npm run typecheck`
- [x] 1.2 Add `QueueService.setPinned` (409 unless needs-review when pinning; unpin removes the field) and `POST /api/tasks/:id/pin`; refuse edit, discard, finish, retry and reply on a pinned task with 409; verify with new tests in `queue-service.test.ts`

## 2. Web

- [x] 2.1 `byStatusGroup` puts pinned tasks first; verify with a web unit test
- [x] 2.2 Pin/Unpin button and pin mark on queue rows; hide Edit, Retry, Mark as finished and Discard on pinned rows; verify in the running app
- [x] 2.3 Pin/Unpin in the task view header; hide the reply box and the Diff tab's Mark as finished / Discard while pinned; verify in the running app at desktop and 320 px widths

## 3. Checks

- [x] 3.1 Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`, all passing

## Workflow follow-up

- Archive the change, validate specs with `openspec validate --all --strict`, commit and push to main.
