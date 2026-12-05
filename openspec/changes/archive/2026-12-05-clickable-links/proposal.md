## Why

Web links only open when they sit in a rendered agent reply (markdown). Everywhere else the app shows text as is (task
messages, the prompt sent to the CLI, tool calls and their output, raw CLI output, script output, commit messages,
errors), so a link there has to be copied by hand.

## What Changes

- Every web link (`http://`, `https://`, `www.`) in text the app shows is clickable and opens in a new tab (the
  desktop app hands it to the default browser), with sentence punctuation around it left out of the link.
- Text in a control that is itself clickable (a collapsed row's toggle) stays plain.

## Capabilities

### New Capabilities

### Modified Capabilities

- `ui-shell`: adds "Links in shown text are clickable".

## Impact

`packages/web` only: a pure link finder (`lib/links.ts`) and a `Linkified` component used where plain text is shown.
