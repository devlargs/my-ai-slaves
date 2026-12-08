## MODIFIED Requirements

### Requirement: Credentials never reach a child process
Every child process SHALL start with an environment that omits `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `CURSOR_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY`, so a CLI always bills the subscription it is logged in with.

#### Scenario: API key in the app's environment
- **WHEN** the app was started with `ANTHROPIC_API_KEY` set and a task runs
- **THEN** the Claude CLI's environment has no `ANTHROPIC_API_KEY`

#### Scenario: Gemini key in the app's environment
- **WHEN** the app was started with `GEMINI_API_KEY` set and a task runs on a Gemini account
- **THEN** the CLI's environment has no `GEMINI_API_KEY`

### Requirement: No AI attribution in commits or PRs
Claude runs SHALL get `--settings` with `attribution: false`, and a local Cursor account's `cli-config.json` SHALL have `attribution.attributeCommitsToAgent` and `attribution.attributePRsToAgent` set to false before each run, so no Co-Authored-By trailer, "Made with" line or PR footer is added. A remote Cursor account's server config SHALL be left as it is. The Antigravity CLI has no attribution setting, so none is set for it.

#### Scenario: Claude run arguments
- **WHEN** a task runs on a Claude account
- **THEN** the CLI arguments include `--settings` with `{"autoContinueAtUsageLimit":false,"attribution":false}`

#### Scenario: Cursor config
- **WHEN** a task runs on a local Cursor account whose config has attribution on
- **THEN** the file is rewritten with both attribution keys false and its other keys kept
