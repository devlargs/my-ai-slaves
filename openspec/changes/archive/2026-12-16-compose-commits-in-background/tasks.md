## 1. Server

- [x] 1.1 Compose lock in `RepoActions`: other graph actions refused (409) while composing; held as an in-flight action so tasks wait
- [x] 1.2 `ComposeCommits` service: account chain pick with fallback on limit / refused login, run the CLI with the compose message, status per repo, stop on shutdown
- [x] 1.3 Routes `POST /api/repos/:id/git/compose` (start) and `GET /api/repos/:id/git/compose` (status); wire in `index.ts`

## 2. Web

- [x] 2.1 `api.composeCommits` / `api.getComposeStatus`; compose no longer creates a task or closes the graph
- [x] 2.2 Overlay "Composing commits with AI…" while composing (also after reopening), toolbar and refresh disabled while working; read the graph again when done; failure inline

## 3. Tests

- [x] 3.1 Server test: exact message sent, no task created, fallback on a limit, 409 while composing, 400 with no account
- [x] 3.2 Web test for the compose utils
