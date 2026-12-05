## ADDED Requirements

### Requirement: Links in shown text are clickable
Every web link (starting `http://`, `https://` or `www.`) in text the app shows SHALL be clickable and open in a new
tab (in the desktop app, the default browser), in rendered agent replies and in text shown as is (task messages,
prompts, tool calls and output, raw CLI and script output, commit messages, errors). Trailing sentence punctuation
SHALL NOT be part of a link. Other schemes SHALL stay plain, as SHALL text inside a control that is itself clickable.

#### Scenario: Link closes a bracket
- **WHEN** shown text reads "(docs: https://en.wikipedia.org/wiki/Foo_(bar))"
- **THEN** the link is "https://en.wikipedia.org/wiki/Foo_(bar)" and the last ")" is plain text

#### Scenario: Link in a task message
- **WHEN** a task's message reads "see https://example.com/issue/4."
- **THEN** "https://example.com/issue/4" is a link that opens in a new tab, and the final "." is not part of it

#### Scenario: Link in script output
- **WHEN** a running script prints "Local: http://localhost:5173/"
- **THEN** the URL in the output is clickable

#### Scenario: Other schemes
- **WHEN** shown text contains "javascript:alert(1)"
- **THEN** it is shown as plain text
