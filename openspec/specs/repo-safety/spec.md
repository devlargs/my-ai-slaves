# repo-safety Specification

## Purpose

Guarantee that running a task never changes a repository's branches, commits or worktrees on the app's own initiative: tasks run in the checkout exactly as it is, and the repo prompts decide how changes are handled.

## Requirements

### Requirement: Tasks run in the checkout as it is
The system SHALL run every task in the repo's registered folder, on whatever branch and with whatever uncommitted changes it has, with no clean-tree requirement, and SHALL leave what the agent did exactly as the agent left it.

#### Scenario: Dirty tree
- **WHEN** a task is queued for a repo with uncommitted changes
- **THEN** the task starts in that folder without asking for a clean tree, and the changes stay as they are

#### Scenario: Agent leaves uncommitted work
- **WHEN** a run ends with files the agent changed but did not commit
- **THEN** the files stay uncommitted on the branch that was checked out, with no branch, commit or worktree added by the app

### Requirement: No branch or commit handling for tasks
The system SHALL NOT create (including `ai/...` branches), check out, switch, reset, commit, stash, push or delete anything in a repository for a task: not in the main repo and not in a cross-repo task's other repos. There are exactly two exceptions: the commit graph actions the user clicks (see `commit-graph-actions`), and the one-time legacy worktree migration below, which commits a worktree's leftover work from an older version onto its branch and removes that worktree.

#### Scenario: Task lifecycle leaves refs alone
- **WHEN** a task is queued, run, replied to, marked finished or discarded
- **THEN** the repo's branches, HEAD, stash list and remote are unchanged by the app

#### Scenario: Other repos of a cross-repo task
- **WHEN** a cross-repo task runs (see cross-repo-tasks)
- **THEN** the app runs no git command that changes any of its other repos

### Requirement: No worktrees
The system SHALL NOT create a git worktree for a task or pass any option that makes a CLI create one, so a repo's `git worktree list` stays as the user left it.

#### Scenario: After a run
- **WHEN** a task's run ends
- **THEN** `git worktree list` in the repo shows only the worktrees that were there before

### Requirement: Only read-only git on a task
For a task, the system SHALL run only read-only git: recording where the checkout is when the task starts (current branch or commit), and working out what changed since (see task-run and task-review). The snapshots a run's changes are worked out from SHALL be written outside the repository, leaving its `.git` folder (index, objects, refs) as it is. Older tasks with an `ai/...` branch from a previous version SHALL be diffed read-only.

#### Scenario: Recording the start
- **WHEN** a task's first run starts
- **THEN** the app reads HEAD and the current branch and changes nothing

#### Scenario: Legacy branch task
- **WHEN** a queued task from an older version has an `ai/<task>` branch
- **THEN** its diff is read from that branch without checking it out

#### Scenario: Recording a run's changes
- **WHEN** a run in a repo with uncommitted and untracked files is recorded
- **THEN** the repo's index and object folder are exactly as the agent left them

### Requirement: One-time legacy worktree migration
At startup the system SHALL move each queued task that still has a worktree from an older version off it once: commit what the worktree held onto its branch (no hooks), remove the worktree folder, keep the branch in the repo, and log "Moved off its worktree: the work is on branch <branch> in the repo." If committing fails, the worktree SHALL be left as it is so no work is lost.

#### Scenario: Old worktree task
- **WHEN** the app starts with a task whose worktree holds uncommitted work
- **THEN** that work is committed onto the task's branch, the worktree is removed, and the task records the branch

#### Scenario: Migration fails
- **WHEN** committing the worktree's work fails
- **THEN** the worktree folder is left untouched

### Requirement: Claude Code cannot make worktrees or loop timers
Every Claude Code run SHALL pass `--disallowedTools EnterWorktree ExitWorktree "Bash(git worktree *)" "Agent(isolation:worktree)" ScheduleWakeup CronCreate`, so the agent cannot enter or create a worktree, run `git worktree`, start a subagent in a worktree, or set a `/loop` timer that would keep a finished headless run alive and silent.

#### Scenario: Claude args
- **WHEN** a Claude Code run starts (local or remote, any mode)
- **THEN** its arguments include `--disallowedTools` followed by `EnterWorktree`, `ExitWorktree`, `Bash(git worktree *)`, `Agent(isolation:worktree)`, `ScheduleWakeup` and `CronCreate`

### Requirement: Cursor cannot make worktrees
Cursor Agent runs SHALL NOT be given `-w` (or any worktree option), and a local Cursor account's `cli-config.json` SHALL deny `Shell(git:worktree*)`, keeping the user's other config entries. A remote Cursor account's server config SHALL be left as it is.

#### Scenario: Cursor args
- **WHEN** a Cursor Agent run starts
- **THEN** its arguments contain no `-w`

#### Scenario: Local cli-config
- **WHEN** a local Cursor account is prepared for a run
- **THEN** its `cli-config.json` denies `Shell(git:worktree*)` and its existing deny rules are kept

### Requirement: No prompt text needed for git safety
The system SHALL NOT add any instruction about branches or worktrees to the text sent to a CLI; the restrictions above come only from CLI options and config (see prompt-assembly).

#### Scenario: Prompt content
- **WHEN** a task's prompt is assembled
- **THEN** it contains no app-written text about worktrees or branches

### Requirement: Antigravity cannot make worktrees
Before each run on a local Gemini account, the system SHALL make the Antigravity CLI's settings file (`~/.gemini/antigravity-cli/settings.json`) deny `command(git worktree)` in `permissions.deny` (deny rules hold in every mode), keeping every other key and rule. A file that exists but isn't valid JSON SHALL be left as it is. A remote Gemini account's server settings SHALL be left as they are.

#### Scenario: Settings file with other rules
- **WHEN** a local Gemini account is prepared and its settings file denies `command(sudo)`
- **THEN** the file denies both `command(sudo)` and `command(git worktree)` and its other keys are kept

#### Scenario: No settings file yet
- **WHEN** the settings file doesn't exist
- **THEN** it is created with only the deny rule
