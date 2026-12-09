## MODIFIED Requirements

### Requirement: Antigravity denied actions fail an empty run
The system SHALL fail an Antigravity task whose result lists denied actions (`denied_actions`) and that has no agent reply, even when the result's status is success. It SHALL name the denied actions. Outside Ask and Plan it SHALL point to the skip-permissions mode in Settings; in Ask and Plan, which always run in plan mode, it SHALL say Gemini can't run commands there and a normal task can. It SHALL NOT suggest the CLI's allow rules (prefix-only: `command(ls)` also runs `ls && touch x`).

#### Scenario: Only denied actions, no reply
- **WHEN** the CLI's result has status `SUCCESS`, an empty response and `denied_actions` naming `command`, and the agent wrote no text
- **THEN** the task fails with a message naming `command` and pointing to skip-permissions in Settings, not "Finished"

#### Scenario: Denied in Ask
- **WHEN** the same happens in an Ask task
- **THEN** the message says commands need a normal task, and suggests neither Settings nor an allow rule

#### Scenario: A reply despite a denial
- **WHEN** the result lists a denied action but the agent replied
- **THEN** the task finishes with that reply
