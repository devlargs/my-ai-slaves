## ADDED Requirements

### Requirement: Antigravity ignores model and effort
The system SHALL NOT send a task's model or effort to the Antigravity CLI, which keeps the Settings model; when a Gemini subscription is picked in the composer, the Model and Effort pickers SHALL be disabled on their defaults and the task SHALL be queued with neither, as for Cursor. Ask and Plan SHALL run it with `--mode plan`, whatever its permission setting.

#### Scenario: Gemini fallback
- **GIVEN** a task with model "opus" whose run falls back to a Gemini account
- **WHEN** it runs there
- **THEN** the CLI gets only the Settings model, if any, and no effort

#### Scenario: Ask on Gemini
- **WHEN** an Ask task runs on a Gemini account whose permission mode is skip-permissions
- **THEN** the CLI gets `--mode plan` and not `--dangerously-skip-permissions`
