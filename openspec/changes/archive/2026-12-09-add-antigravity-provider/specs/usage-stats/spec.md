## ADDED Requirements

### Requirement: Antigravity token usage
The system SHALL record a Gemini run's token usage, as `Each run's token usage is recorded` does, from its result's usage: input tokens, output plus thinking tokens as output, and cache-read tokens. Antigravity reports no cache writes or cost, so those are zero and none.

#### Scenario: Gemini run
- **WHEN** a Gemini run's result reports 100 input, 20 output, 5 thinking and 50 cache-read tokens
- **THEN** its entry carries 100 input, 25 output, 50 cache-read and 0 cache-write tokens and no cost

### Requirement: Gemini quota bars
The system SHALL, after every Gemini run and status check, read `agy usage --json` and keep the most-used five-hour and weekly windows across its model groups as the account's session and weekly usage, shown and stored as `Session and weekly usage bars` says. Output it can't read SHALL change nothing.

#### Scenario: Gemini quota
- **WHEN** after a Gemini run `agy usage --json` reports its five-hour window with 30% left and its weekly window with 90% left
- **THEN** the account shows "Current session" 70% used and "This week" 10% used

#### Scenario: Unreadable quota
- **WHEN** `agy usage --json` prints something that isn't JSON
- **THEN** the account's bars stay as they were
