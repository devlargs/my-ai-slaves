## Why

A pinned task's queue row showed two pins: a coral pin mark beside the status badge and a crossed-out pin (the Unpin
button) at the right. Users read them as two different things and didn't know which one to press.

## What Changes

- The pin mark beside the status badge is gone.
- The Pin button keeps its place and shape: outlined grey when not pinned, filled coral when pinned; pressing the
  filled pin unpins. The task view's button uses the same filled pin with its "Unpin" label.

## Capabilities

### Modified Capabilities
- `task-queue`: a pinned row shows the pin once, as the filled Pin button.

## Impact

- `packages/web`: pages/queue/queue-list.tsx, pages/queue/task-detail.tsx (PinTaskButton).
