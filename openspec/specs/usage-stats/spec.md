# usage-stats Specification

## Purpose

The Statistics page shows how many tokens tasks used, overall and per subscription, over a chosen time range, as the CLIs reported
them for each run.

## Requirements

### Requirement: Each run's token usage is recorded
The system SHALL record, for every run that ends with token counts, the run's input, output, cache-read and cache-write tokens and
Claude's cost estimate on the activity entry that ends it, together with the time, task, repository and account. Claude's counts
SHALL come from the result's per-model usage (subagents included), else its usage; a stopped run SHALL count its steps, each message
once.

#### Scenario: Finished run
- **WHEN** a Claude run finishes reporting 10 input, 20 output, 30 cache-read and 40 cache-write tokens and $0.01
- **THEN** its finished entry carries that usage and Statistics has one record for the run

### Requirement: Usage served without reading every activity file
The system SHALL answer `GET /api/stats/usage` with every recorded run's usage, oldest first, from the activity log's summary
(see `data-storage` › "Activity index"), so opening the page doesn't parse every activity file. Runs on a deleted subscription
SHALL be left out; runs on a hidden subscription or a task with a hidden repository are left out by `visibility` › "Hidden items
are left out of every response". The activity log itself keeps them.

#### Scenario: Deleted subscription
- **WHEN** a subscription with recorded runs is deleted
- **THEN** its runs no longer appear in the usage response or on the page

### Requirement: Time range
The system SHALL let you pick the range Last 7 days, Last 30 days (the default), Last 90 days or All time, counted in whole local
days up to today, and remember the choice in the browser.

#### Scenario: Remembered range
- **WHEN** you pick "Last 7 days" and open the page again later
- **THEN** it shows the last 7 days

### Requirement: Overall totals
The system SHALL show, for the picked range, total tokens (input + output + cache read + cache write), input, output, runs, cache
read, cache write and "Est. API cost" (Claude's own estimate, "—" when no run reported one, noted as not billed to subscriptions).
Numbers of 10,000 or more SHALL show in compact form with the full number on hover.

#### Scenario: No cost reported
- **WHEN** only Cursor runs are in the range
- **THEN** Est. API cost shows "—"

### Requirement: Tokens over time
The system SHALL draw a bar per day of the range (per week, labelled "Week of <date>", when the range is longer than 90 days), from
the range's first day to "Today"; All time SHALL start at the first recorded run or a week ago, whichever is earlier. Hovering a bar
SHALL show its date, tokens and runs; otherwise the chart header shows the peak.

#### Scenario: Hover a day
- **WHEN** you hover the bar for Dec 3
- **THEN** the header shows "Dec 3 · <tokens> tokens · <n> runs"

### Requirement: Per subscription table
The system SHALL list every subscription in Settings order, ones without runs included, with provider, email, host, runs, input,
output, cache read, cache write, total and a bar for its share of all tokens. With no accounts it SHALL say "No accounts yet. Add one
on the Settings page." When a Cursor account exists, it SHALL note that Cursor Agent doesn't report token counts, so its runs are
counted but may show no tokens.

#### Scenario: Account with no runs
- **WHEN** a subscription has no runs in the range
- **THEN** it is listed with zero runs and zero tokens

### Requirement: Refresh
The system SHALL refetch the usage when you click Refresh and whenever the list of subscriptions changes; it SHALL NOT poll.

#### Scenario: Subscription added
- **WHEN** a subscription is added while the page is open
- **THEN** the usage is fetched again and the new subscription appears in the table

### Requirement: Session and weekly usage bars
The system SHALL keep each Claude account's 5-hour session and weekly usage, as every Claude run reports it, in
`.data/usage-limits.json` (written only when a run reports a change, shared by every platform, never synced), and show them
under the account on Settings as "Current session" and "This week" bars with percent used and reset time, in the warning
colour from 75% and the danger colour from 90%. No login or token SHALL be read for it.

#### Scenario: Bars after a run
- **WHEN** a run reports the session window 42% used and the weekly window 80% used
- **THEN** the account shows "Current session" 42% used and "This week" 80% used in the warning colour

#### Scenario: Window has reset
- **WHEN** a window's reset time has passed
- **THEN** its bar shows 0% and "Reset: updates on the next run"

#### Scenario: Not in the live output
- **WHEN** a Claude run streams its rate-limit information
- **THEN** the task's live output shows nothing for it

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
