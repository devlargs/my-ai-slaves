# Spec Delta

## Purpose

Defines the per-task choices that change how a task's runs behave without changing its prompt: the Ask / Plan / Auto
mode, the Claude Code model and effort, and tasks that run with no repository at all.

## ADDED Requirements

### Requirement: Mode per task
The system SHALL store a mode on every task, one of Ask, Plan or Auto (default Auto), picked in the composer's Mode picker, and SHALL apply it to every run of the task, first run and replies. A mode outside these three SHALL be refused with 400.

#### Scenario: Default mode
- **WHEN** a task is created without a mode (composer untouched or API)
- **THEN** its mode is Auto

#### Scenario: Unknown mode
- **WHEN** a task is created with mode "yolo"
- **THEN** the request is refused with 400

#### Scenario: Mode shown on the task
- **WHEN** a task in Ask or Plan mode is opened
- **THEN** its details show "mode ask" or "mode plan" (Auto is not shown)

### Requirement: Composer mode not remembered
The system SHALL start the composer's Mode picker on Auto for every new task and after a task is queued, and SHALL NOT remember the last mode picked.

#### Scenario: After queueing a Plan task
- **WHEN** the user queues a task in Plan mode
- **THEN** the composer's Mode picker is back on Auto

### Requirement: Ask mode is read-only
The system SHALL run an Ask task so the CLI can read but not change anything: Claude Code with `--permission-mode plan` and `Edit`, `Write` and `NotebookEdit` added to the disallowed tools; Cursor Agent with `--mode ask`, never `--force`, whatever the Settings permission mode.

#### Scenario: Ask on Claude Code
- **WHEN** an Ask task runs on a Claude account
- **THEN** the CLI gets `--permission-mode plan` and the disallowed tools include Edit, Write and NotebookEdit

#### Scenario: Ask on Cursor with force in Settings
- **GIVEN** Cursor's Settings permission mode is force
- **WHEN** an Ask task runs on Cursor
- **THEN** the CLI gets `--mode ask` and not `--force`

### Requirement: Plan mode proposes without editing
The system SHALL run a Plan task with Claude Code `--permission-mode plan` (edit tools not removed) and Cursor Agent `--mode plan`, never `--force`.

#### Scenario: Plan on Claude Code
- **WHEN** a Plan task runs on Claude
- **THEN** the permission mode is plan and Edit is not in the disallowed tools

#### Scenario: Plan on Cursor
- **WHEN** a Plan task runs on Cursor
- **THEN** the CLI gets `--mode plan`

### Requirement: Auto mode uses Settings
The system SHALL run an Auto task with the provider's permission mode from Settings.

#### Scenario: Auto on Claude
- **WHEN** an Auto task runs on Claude
- **THEN** `--permission-mode` is the Settings value

### Requirement: Read-only tasks have no Diff tab
The system SHALL NOT show a Diff tab for an Ask or Plan task in the queue, since what changed in the checkout meanwhile is not its work.

#### Scenario: Plan task waiting for review
- **WHEN** a Plan task that ran is opened
- **THEN** only its Live and History tabs are shown

### Requirement: Reply box mode picker
The system SHALL show a Mode picker in the reply box, starting on Auto for a Plan task and on the task's own mode otherwise; the mode sent with a reply SHALL become the task's mode for that run and every later one. A reply sent without a mode SHALL keep the task's mode.

#### Scenario: Approving a plan
- **GIVEN** a Plan task waiting for review
- **WHEN** the user replies "go ahead" with the reply box's default mode
- **THEN** the reply runs in Auto (no plan permission mode) and the task's mode is Auto from then on

#### Scenario: Ask task reply
- **WHEN** the reply box opens on an Ask task
- **THEN** its Mode picker starts on Ask

### Requirement: Model per task
The system SHALL let the composer pick a model for a task ("Default model", Fable, Opus, Sonnet, Haiku, or a full model name given through the API), store it on the task and send it to Claude Code as `--model <model>` on every run of the task, replies included; with no pick, the Settings model (if any) is sent.

#### Scenario: Opus picked
- **WHEN** a task with model "opus" runs on Claude
- **THEN** the CLI gets `--model opus`

#### Scenario: No pick and no Settings model
- **WHEN** a task with no model runs and Settings has no Claude model
- **THEN** no `--model` flag is sent

#### Scenario: Model that looks like a flag
- **WHEN** a task is created with model "--dangerously-skip-permissions"
- **THEN** the request is refused with 400

### Requirement: Effort per task
The system SHALL let the composer pick an effort ("Default effort", Low, Medium, High, Extra high, Max = low, medium, high, xhigh, max), store it on the task and send it to Claude Code as `--effort <level>` on every run; with no pick no `--effort` is sent. Any other level SHALL be refused with 400.

#### Scenario: Extra high
- **WHEN** a task with effort "xhigh" runs on Claude
- **THEN** the CLI gets `--effort xhigh`

#### Scenario: Unknown effort
- **WHEN** a task is created with effort "extreme"
- **THEN** the request is refused with 400

### Requirement: Model and effort remembered in the composer
The system SHALL remember the composer's last model and effort picks in this browser for the next task, and SHALL show the task's own picks when a draft is opened for editing.

#### Scenario: Next task
- **WHEN** the user picks Opus, queues a task, and starts a new one
- **THEN** the Model picker still shows Opus

### Requirement: Cursor ignores model and effort
The system SHALL NOT send a task's model or effort to Cursor Agent, which keeps the Settings model; when a Cursor subscription is picked in the composer, the Model and Effort pickers SHALL be disabled on their defaults and the task SHALL be queued with neither.

#### Scenario: Cursor fallback
- **GIVEN** a task with model "opus" whose run falls back to a Cursor account
- **WHEN** it runs on Cursor
- **THEN** the CLI gets only the Settings model, if any, and no `--effort`

#### Scenario: Cursor picked in the composer
- **WHEN** the user picks a Cursor subscription in the composer
- **THEN** Model and Effort are disabled and explained as Claude Code options

### Requirement: No-repository option
The system SHALL offer "No repository" in the composer's repo picker (and an "ask without a repository" link when no repo can be picked), stored as the task's repo `_none`, which is never a valid repo id.

#### Scenario: Picking No repository
- **WHEN** the user picks "No repository"
- **THEN** any other repos are dropped, repo prompts are not offered, and the Mode picker shows Ask and is disabled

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
The system SHALL store a no-repository task's mode as Ask whatever mode is requested, and SHALL keep it Ask for every reply whatever mode the reply asks for.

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
The system SHALL give a no-repository task no repo prompts, no other repos, no git (no checkout recorded) and no diff: its prompt is the global base prompt, the bound saved prompts and the message (plus attached files), and asking for its diff SHALL answer 409.

#### Scenario: Prompt and diff
- **GIVEN** global base "GLOBAL RULES"
- **WHEN** a no-repository task "what is a monad?" runs
- **THEN** the CLI receives "GLOBAL RULES\n\nwhat is a monad?"
- **AND** its diff request is refused with 409 "This task has no repository, so there is nothing to diff."

#### Scenario: Repo fields given through the API
- **WHEN** a no-repository task is created with repoPromptIds or extraRepos
- **THEN** they are dropped

### Requirement: No-repository name in lists
The system SHALL show a no-repository task's repo as "No repository" in the queue and History, and History search SHALL match that name.

#### Scenario: History search
- **WHEN** the user searches History for "No repository"
- **THEN** ended no-repository tasks are listed
