# Proposal

## Why

Logging in to a Cursor account on an SSH host always ends as failed. The app never runs `cursor-agent status` on a
server (old versions start a login instead), so the remote check returns `unknown`
(`packages/server/src/providers/cursor-agent/adapter.ts`), and `LoginService.isLoggedIn` treats `unknown` as logged out
(`packages/server/src/login/login-service.ts`). The `cli-login` spec says a remote Cursor login's result comes from the
login command finishing successfully.

## What Changes

- A remote Cursor login whose `agent login` exits successfully counts as logged in; a failed or cancelled one does not.
- No status command is ever run on a server.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: code-only bug fix to match `cli-login`.
