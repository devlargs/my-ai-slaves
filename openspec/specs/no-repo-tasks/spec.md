# no-repo-tasks Specification

## Purpose

Tasks that run with no repository at all: Ask-only questions, run on a picked subscription of this computer in an empty
scratch folder, with no repo prompts, no git and no diff.

## Requirements

### Requirement: No-repository option
The system SHALL offer "No repository" in the composer's repo picker (and an "ask without a repository" link when no repo can be picked), stored as the reserved repo id `_none` (the id the API uses for it), which is never a valid repo id.

#### Scenario: Picking No repository
- **WHEN** the user picks "No repository"
- **THEN** any other repos are dropped, repo prompts are not offered, and the Mode picker shows Ask and is disabled
- **AND** the composer says "No repository: pick the subscription to ask with. It runs read-only (Ask) in an empty folder." until a subscription is picked

### Requirement: No-repository tasks need a picked local subscription
The system SHALL require a picked subscription for a no-repository task that is not a draft (400 "Pick the subscription to ask with: a task with no repository has no account chain."), SHALL offer only this computer's subscriptions and no "Repo's account chain" choice in the composer, and SHALL never fall back to another account.

#### Scenario: No subscription picked
- **WHEN** a no-repository task is queued without a picked subscription
- **THEN** the request is refused with 400

#### Scenario: Draft without a subscription
- **WHEN** a no-repository draft is saved without a subscription
- **THEN** it is accepted

#### Scenario: Remote subscription through the API
- **WHEN** a no-repository task names a subscription on an SSH host
- **THEN** it waits, since that account does not run on this computer

### Requirement: No-repository tasks are always Ask
The system SHALL store a no-repository task's mode as Ask whatever mode is requested, and SHALL keep it Ask for every reply whatever mode the reply asks for; the reply box's Mode picker SHALL show Ask and be disabled. Ask runs read-only as `task-modes` › Ask mode is read-only defines.

#### Scenario: Auto requested
- **WHEN** a no-repository task is created with mode Auto
- **THEN** its mode is Ask and its runs are read-only

#### Scenario: Reply asks for Auto
- **WHEN** a reply to a no-repository task is sent with mode Auto
- **THEN** the task stays Ask and the reply runs read-only

### Requirement: No-repository tasks run in a scratch folder
The system SHALL run a no-repository task in an empty scratch folder on this computer, `<system temp>/my-ai-slaves-ask` (or the folder in `SLAVES_ASK_DIR`), creating it if missing.

#### Scenario: First no-repository task
- **WHEN** a no-repository task runs and the scratch folder does not exist
- **THEN** it is created and the CLI runs there

### Requirement: No-repository tasks have no repo context
The system SHALL give a no-repository task no repo prompts, no other repos, no git (no checkout recorded) and no diff: its prompt is the global base prompt, the bound saved prompts and the message (plus attached files), and asking for its diff SHALL answer 409. Its `/` skill menu is `repo-skills` › Skills for a task with no repository.

#### Scenario: Prompt and diff
- **GIVEN** global base "GLOBAL RULES"
- **WHEN** a no-repository task "what is a monad?" runs
- **THEN** the CLI receives "GLOBAL RULES\n\nwhat is a monad?"
- **AND** its diff request is refused with 409 "This task has no repository, so there is nothing to diff."

#### Scenario: Repo fields given through the API
- **WHEN** a no-repository task is created through the API with repo prompts or other repos
- **THEN** they are dropped

### Requirement: No-repository name in lists
The system SHALL show a no-repository task's repo as "No repository" in the queue and History, and History search SHALL match that name.

#### Scenario: History search
- **WHEN** the user searches History for "No repository"
- **THEN** ended no-repository tasks are listed
