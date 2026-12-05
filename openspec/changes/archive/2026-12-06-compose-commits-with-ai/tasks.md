# Tasks

## 1. Web

- [x] 1.1 Pure helper: `canComposeCommits` (staged > 0, no merge, no conflicts, not busy) and `composeCommitsTask(repoId)` (the request: message, account chain, Auto mode, no repo prompts), with tests
- [x] 1.2 WIP panel: "Compose commits with AI" button next to "Commit options", enabled per 1.1; on click queue the task, close the graph and open the task in the Queue
- [x] 1.3 Queue page selects a task asked for while it is already showing

## 2. Verification

- [x] 2.1 `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` pass; check the button on a scratch app copy (disabled with nothing staged, enabled after staging, queues and opens the task)
