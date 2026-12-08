# Proposal

## Why

Settings → Subscription accounts lists every account, including ones no working repo uses any more (the repo
that chained them is unreachable, or its folder isn't set on this computer). They take room and their usage bars
are noise.

## What Changes

- The Subscription accounts list shows only accounts in the chain of at least one usable repo: a repo that is not
  unreachable, whose folder is found on this computer and whose path is set here. Hidden repos already don't count
  (they aren't served).
- The other accounts are folded behind a "Show N not used by any repo" button under the list ("Hide unused"
  folds them again), so they can still be logged in, checked, reordered or deleted. An account you just added
  stays shown.
- With no repos at all, every account is listed.
- Dragging the shown accounts keeps the folded ones in their places in the saved order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `subscriptions`: the account list on Settings hides accounts no usable repo uses.

## Impact

- `packages/web`: settings page accounts card, a pure helper in `lib/` with tests. No server, API or data change.
