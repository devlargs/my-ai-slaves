## ADDED Requirements

### Requirement: Gemini settings group
The General section SHALL show a "Gemini (Antigravity)" group only once a Gemini subscription exists, setting the CLI binary (default `agy`), the model (blank = the CLI's default) and the permission mode (auto, accept-edits, skip-permissions; default auto). These settings SHALL be saved in `settings.json` only once they are saved from the page.

#### Scenario: Older settings file
- **WHEN** `settings.json` has no Gemini settings
- **THEN** it loads unchanged and Gemini runs with `agy`, no model and auto
