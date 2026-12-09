## ADDED Requirements

### Requirement: Account picker lists only used subscriptions
The composer's account picker SHALL list only the subscriptions Settings lists (`subscriptions` › Settings lists only accounts a usable repo uses), plus the one already picked. When that leaves none that can take the task, it SHALL list every subscription that can.

#### Scenario: Unused subscriptions are left out
- **GIVEN** `dev-claude` is only in the chain of an unreachable repo and `gemini` is in no chain
- **WHEN** you open the Account picker
- **THEN** neither `dev-claude` nor `gemini` is listed

#### Scenario: A loaded draft keeps its unused subscription
- **WHEN** you load a draft whose account override is `gemini`, which no usable repo uses
- **THEN** `gemini` is listed and picked
