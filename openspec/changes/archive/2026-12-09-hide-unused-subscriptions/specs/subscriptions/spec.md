## ADDED Requirements

### Requirement: Settings lists only accounts a usable repo uses
The Subscription accounts list on Settings SHALL show only accounts in the account chain of at least one usable repo: one
that is not unreachable, whose folder is found on this computer and whose path is set here. With no repos every account
SHALL be shown.

#### Scenario: Repo unreachable
- **WHEN** `dev-claude` is only in the chain of a repo on an SSH host that is unreachable
- **THEN** Settings doesn't list `dev-claude`

#### Scenario: Path not set here
- **WHEN** `tinsel-claude` is only in the chain of a repo whose path isn't set on this computer
- **THEN** Settings doesn't list `tinsel-claude`

### Requirement: Unused accounts are folded, not lost
The accounts left out SHALL be folded behind a "Show N not used by any repo" button under the list, which shows them with
their actions ("Hide unused" folds them again). An account added on the page SHALL stay shown. Reordering the shown accounts
SHALL keep the folded ones in their places.

#### Scenario: Show unused
- **WHEN** one account is folded and you click "Show 1 not used by any repo"
- **THEN** it is listed with its actions, and "Hide unused" folds it again

#### Scenario: Drag keeps folded accounts in place
- **WHEN** the accounts are `a`, `x` (unused), `b` and you drag `b` above `a`
- **THEN** the saved order is `b`, `x`, `a`
