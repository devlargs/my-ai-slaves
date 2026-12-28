# task-modes Specification

## Purpose

Defines the per-task choices that change how a task's runs behave without changing its prompt: the Ask / Plan / Auto
mode and the Claude Code model and effort. Tasks with no repository are in `no-repo-tasks`.

## Requirements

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

### Requirement: Reply box mode picker
The system SHALL show a Mode picker in the reply box, on the queue and in History, starting on Auto for a Plan task and on the task's own mode otherwise (in History, the last mode logged for the task); the mode sent with a reply SHALL become the task's mode for that run and every later one. A reply sent without a mode SHALL keep the task's mode. This is the one home of the reply box's mode rule. (Ask and Plan tasks have no Diff tab in the queue: `task-review` › When the Diff tab is offered.)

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

### Requirement: Composer pickers remembered
The composer's model and effort picks SHALL be remembered in this browser, across restarts, until a task is queued; its Mode picker SHALL start on Auto for every new task and SHALL NOT be remembered; opening a draft SHALL show the draft's own picks. What changes after queueing is `task-queue` › Composer picks after queueing.

#### Scenario: Restart
- **WHEN** the user picks Opus and Plan, then restarts the app without queueing
- **THEN** the Model picker shows Opus and the Mode picker shows Auto

#### Scenario: Opening a draft
- **WHEN** a draft saved with effort High is opened while the composer shows Low
- **THEN** the Effort picker shows High

### Requirement: Cursor ignores model and effort
The system SHALL NOT send a task's model or effort to Cursor Agent, which keeps the Settings model; when a Cursor subscription is picked in the composer, the Model and Effort pickers SHALL be disabled on their defaults and the task SHALL be queued with neither.

#### Scenario: Cursor fallback
- **GIVEN** a task with model "opus" whose run falls back to a Cursor account
- **WHEN** it runs on Cursor
- **THEN** the CLI gets only the Settings model, if any, and no `--effort`

#### Scenario: Cursor picked in the composer
- **WHEN** the user picks a Cursor subscription in the composer
- **THEN** Model and Effort are disabled and explained as Claude Code options

### Requirement: Antigravity ignores model and effort
The system SHALL NOT send a task's model or effort to the Antigravity CLI, which keeps the Settings model; when a Gemini subscription is picked in the composer, the Model and Effort pickers SHALL be disabled on their defaults and the task SHALL be queued with neither, as for Cursor. Ask and Plan SHALL run it with `--mode plan`, whatever its permission setting.

#### Scenario: Gemini fallback
- **GIVEN** a task with model "opus" whose run falls back to a Gemini account
- **WHEN** it runs there
- **THEN** the CLI gets only the Settings model, if any, and no effort

#### Scenario: Ask on Gemini
- **WHEN** an Ask task runs on a Gemini account whose permission mode is skip-permissions
- **THEN** the CLI gets `--mode plan` and not `--dangerously-skip-permissions`
