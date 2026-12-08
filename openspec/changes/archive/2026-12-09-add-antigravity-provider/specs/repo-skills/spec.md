## ADDED Requirements

### Requirement: Antigravity ignores skills
Skills SHALL have no effect on Antigravity runs: no option is added for them, and the menu SHALL say Gemini ignores them, as for Cursor.

#### Scenario: Gemini task with a skill
- **WHEN** a task with `/review` in its message runs on a Gemini account
- **THEN** the message is sent as written and no skill option is passed
