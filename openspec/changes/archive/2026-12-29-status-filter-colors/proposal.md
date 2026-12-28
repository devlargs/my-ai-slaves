# Proposal

## Why

Every row of the Queue page's Status dropdown looks the same, so the user has to read each word to find a status, while the task list already gives each status its own colour.

## What Changes

- Each status in the Status dropdown gets a dot and its name in the colour its badge has in the list.
- The closed dropdown shows the dots of the ticked statuses.
- Pinned, Pending and Draft stay neutral, as in the list, and differ by their dot.
- Out of scope: new badge colours, colours in the Repo dropdown, any change to what the filters list.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-queue`: the Status filter shows each status in its badge's colour.

## Impact

- `packages/web`: the filter dropdown, the Status options and the status badge's colour map.
- No server, data file, API or dependency change. Same on macOS and Windows.
