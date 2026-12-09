# Tasks

## 1. Shared + server

- [x] 1.1 Optional `waitingReply` (a TaskReply) on `Task`, no default
- [x] 1.2 `reply` accepts pinned tasks; pending/running tasks get a waiting reply; one reply at a time covers it
- [x] 1.3 Run ends (success, stopped with a session, failed reply) send the waiting reply; other ends keep it
- [x] 1.4 `cancelReply` + `POST /api/tasks/:id/cancel-reply`
- [x] 1.5 Server tests: pinned reply, reply while running sent after the run, stop sends it, second reply 409, cancel-reply

## 2. Web

- [x] 2.1 Reply box on pinned, pending and running tasks, with "Sent when the current run ends." while pending/running
- [x] 2.2 Row: "Reply queued" + cancel for a waiting reply; Stop and cancel on pinned rows; search covers the waiting reply
- [x] 2.3 Web util tests; check in the running app on scratch data

## 3. Verify

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `openspec validate --all --strict`
