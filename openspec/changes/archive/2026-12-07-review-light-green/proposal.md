## Why

Tasks waiting for review are shown in amber, the same colour as warnings (a limited subscription, Offline sync), so
"waiting for you" reads like "something is wrong". A calm light green says "ready to look at" and still sits apart
from the darker emerald of done.

## What Changes

- Add a `review` colour pair (`--color-review-soft` / `--color-review-ink`) to the design tokens: a light leaf green
  (hue ~130°, paler and yellower than `success`) in light and dark themes.
- The task status badge for needs-review ("review") uses it instead of the warning colour.
- The sidebar Queue count uses it instead of amber while any task waits for review.

## Capabilities

### New Capabilities

### Modified Capabilities
- `ui-shell`: the Queue item's count is light green, not amber, while a task waits for review.

## Impact

- `packages/web`: tokens.css, index.css, ui/badge.tsx, components/status.tsx, App.tsx; design.md documents the token.
