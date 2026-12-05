# Proposal

## Why

A No-repository task needs a picked local subscription (`no-repo-tasks`). Only the composer enforces "local": the server
accepts a remote `accountOverride` (`packages/server/src/services/queue-service.ts`), and such a task can never be
served, since remote accounts only serve repos on their own host.

## What Changes

- `POST /api/tasks` (and edits/replies that change the account) refuse a remote account for a No-repository task with a
  400.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None: code-only fix to match `no-repo-tasks`.
