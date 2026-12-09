# Proposal

## Why

Settings folds the subscription accounts no usable repo uses, but the composer's Account picker still lists every
account (for example SSH-host accounts whose repos are unreachable, or an account no repo chains). Picking one of them
is almost never what you want, and the list is noise.

## What Changes

- The composer's Account picker lists the same accounts Settings shows: those in the chain of at least one usable repo
  (`subscriptions` › Settings lists only accounts a usable repo uses).
- The account already picked (for example a loaded draft's override) stays listed even when unused.
- When the rule leaves no account to list (a no-repo task with no used local account), every account that can take the
  task is listed, so the task can still be sent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: new requirement "Account picker lists only used subscriptions".

## Impact

- `packages/web`: the composer's picks hook and a pure helper in `composer.utils.ts` with tests. No server, API or data
  change.
