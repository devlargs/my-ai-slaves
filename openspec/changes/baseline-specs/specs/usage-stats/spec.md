# Spec Delta

## Purpose

The Statistics page shows how many tokens tasks used, overall and per subscription, over a chosen time range, as the CLIs reported
them for each run.

## ADDED Requirements

### Requirement: Each run's token usage is recorded
The system SHALL record, for every run that ends with token counts, the run's input, output, cache-read and cache-write tokens and
Claude's cost estimate on the activity entry that ends it, together with the time, task, repository and account. Claude's counts
SHALL come from the result's per-model usage (subagents included), else its usage; a stopped run SHALL count its steps, each message
once.

#### Scenario: Finished run
- **WHEN** a Claude run finishes reporting 10 input, 20 output, 30 cache-read and 40 cache-write tokens and $0.01
- **THEN** its finished entry carries that usage and Statistics has one record for the run

### Requirement: Usage served from the activity index
The system SHALL answer `GET /api/stats/usage` with every recorded run's usage, oldest first, read from the activity log's index
(brought up to date first), so the page needs no full parse of the activity files. Runs on a deleted subscription, a hidden
subscription or a hidden repository SHALL be left out (see `visibility`); the activity log itself keeps them.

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
