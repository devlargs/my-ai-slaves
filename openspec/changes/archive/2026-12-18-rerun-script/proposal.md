# Proposal: re-run a script from the Running Scripts page

## Why

Restarting a dev server from the Running Scripts page takes a Stop there, then a trip to the Repos page to click
Run again.

## What Changes

- Each row on the Running Scripts page gets a Re-run button next to Stop. It stops the script (the same Stop as
  the button beside it) and, once the run has ended, starts the same script again in the same repo.
- While a re-run is in progress both buttons are disabled and Re-run shows a spinner. If starting it again fails,
  the row is gone like after a Stop (the list refetches on script changes).

## Capabilities

### Modified Capabilities

- `repo-scripts`: "Running Scripts page" lists a Re-run button per row; new "Re-run a running script".

## Impact

`packages/web` only: the Running Scripts page hook and row. It uses the existing stop and run endpoints; the stop
endpoint already answers only after the run has ended.
