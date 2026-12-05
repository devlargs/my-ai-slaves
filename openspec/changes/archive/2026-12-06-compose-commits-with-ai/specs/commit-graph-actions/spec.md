## ADDED Requirements

### Requirement: Compose commits with AI
The WIP panel's commit box SHALL offer "Compose commits with AI" next to "Commit options", enabled only when at least
one file is staged, no merge is in progress, no file is conflicted and no graph action is running.

#### Scenario: Nothing staged
- **WHEN** the WIP panel shows unstaged files only
- **THEN** "Compose commits with AI" is disabled

#### Scenario: During a merge
- **WHEN** a merge is in progress
- **THEN** "Compose commits with AI" is disabled

### Requirement: Composing queues a task
Clicking "Compose commits with AI" SHALL queue a task on that repo (account chain, Auto mode, none of the repo's
prompts) whose own message asks the AI to split the staged changes into logical commits, keep unstaged changes
uncommitted, and not push, switch branches or rewrite commits. The graph SHALL close and the task SHALL open in the
Queue. The app itself SHALL NOT run git for it.

#### Scenario: Compose staged changes
- **WHEN** two files are staged and the user clicks "Compose commits with AI"
- **THEN** a task titled "Compose the staged changes into commits" is queued on the repo, the graph closes and the task opens in the Queue
