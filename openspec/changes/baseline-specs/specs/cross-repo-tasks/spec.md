# Spec Delta

## Purpose

Defines tasks that span several repositories: a main repo the CLI runs in plus other repos it is given access to, each
with its own ticked repo prompts, all on the same machine.

## ADDED Requirements

### Requirement: Other repos on a task
The system SHALL accept a list of other repos (`extraRepos`) when a task is created through the API, stored on the task with the repo prompts ticked for each, ignoring duplicates and the main repo itself, and SHALL refuse an unknown or hidden repo id with 404.

#### Scenario: Main repo listed again
- **WHEN** a task on repo A is created with extraRepos [B, A]
- **THEN** its other repos are only B

#### Scenario: Unknown repo
- **WHEN** a task is created with extraRepos ["nope"]
- **THEN** the request is refused with 'No repo "nope"'

### Requirement: Same machine only
The system SHALL refuse a task whose other repo is on a different machine (this computer or an SSH host) than its main repo, with 400 "<repo> is on <machine> but <main> is on <machine>. A task's repos must be on the same machine."

#### Scenario: Local main, remote other
- **WHEN** a task on a local repo is created with another repo on an SSH host
- **THEN** the request is refused with 400

### Requirement: Composer picks one repo
The system SHALL let the composer pick only one repo; picking a repo (or "No repository") SHALL drop any other repos a draft carried, so new cross-repo tasks are made only through the API. A task or draft that already has other repos SHALL show them ("+N", "also: ...").

#### Scenario: Editing a cross-repo draft
- **GIVEN** a draft with other repos opened in the composer
- **WHEN** the user picks a repo in the picker
- **THEN** the draft's other repos are dropped

#### Scenario: Cross-repo task shown
- **WHEN** a task with other repos is opened
- **THEN** its details list them after "also"

### Requirement: CLI runs in the main repo with the others added
The system SHALL run a cross-repo task's CLI in the main repo's folder and pass each other repo's folder with `--add-dir`, before the attachment folders.

#### Scenario: Two repos
- **WHEN** a task on repo A with other repo B runs
- **THEN** the CLI's working folder is A and it gets `--add-dir <B's path>`

### Requirement: Other repos listed in the prompt
The system SHALL tell the CLI where the other repos are with the "Other repositories:" list, as defined in `prompt-assembly`.

#### Scenario: Prompt of a cross-repo task
- **WHEN** a cross-repo task runs
- **THEN** its prompt ends with "Other repositories:" and one "- <name>: <path>" line per other repo (before any attached files list)

### Requirement: Other repos' prompts
The system SHALL send each other repo's ticked prompts after the main repo's, in the task's order of repos and each repo's list order; prompts not ticked for a repo given through `extraRepoPromptIds` default to that repo's default prompts, and an unknown prompt id SHALL be refused.

#### Scenario: Defaults for the other repo
- **GIVEN** other repo B has a default prompt "OTHER RULES" and a non-default one
- **WHEN** a task on A with B is created without extraRepoPromptIds and runs
- **THEN** the prompt has A's ticked prompts, then "OTHER RULES", then the message, and B's non-default prompt is not sent

#### Scenario: Ticked per repo
- **WHEN** a task is created with extraRepoPromptIds {B: ["deploy-notes"]}
- **THEN** only B's "deploy-notes" prompt is sent for B

#### Scenario: Unknown prompt id
- **WHEN** extraRepoPromptIds names a prompt B does not have
- **THEN** the request is refused with "Unknown repo prompt(s): <id>"

#### Scenario: Received line
- **WHEN** a cross-repo task's view is opened
- **THEN** the "received" line names other repos' prompts as "<repo>: <prompt>"

### Requirement: Other repos are left as they are
The system SHALL NOT change any of a cross-repo task's other repos: no branch, checkout, commit, stash or reset there (as defined in `repo-safety`); their ticked repo prompts tell the agent how to handle changes in them.

#### Scenario: Other repo on its own branch with edits
- **GIVEN** other repo B checked out on "feature/mine" with uncommitted edits
- **WHEN** the task runs and is marked finished
- **THEN** B is still on "feature/mine" with its edits and only what the agent changed

### Requirement: Every repo of the task is busy while it runs
The system SHALL hold the main repo and every other repo of a running cross-repo task, so no other task starts in any of them until it ends (as defined in `task-run`).

#### Scenario: Task on the other repo
- **GIVEN** a running task on A with other repo B
- **WHEN** a task on B is queued
- **THEN** it waits with "Waiting for the other task on this repo to finish." and starts when the first task ends

### Requirement: Other repo availability
The system SHALL keep a cross-repo task waiting while any of its other repos is no longer registered, unreachable or without a path on this machine, with the same waiting notes as for the main repo.

#### Scenario: Other repo unreachable
- **WHEN** a pending cross-repo task's other repo cannot be reached
- **THEN** it waits with "Unable to load <repo> at this time (...). Retrying automatically."

### Requirement: Repo in a queued task cannot be removed
The system SHALL refuse to remove a repo that is the main or another repo of a task still in the queue.

#### Scenario: Remove other repo
- **WHEN** the user removes repo B while a queued task lists B as another repo
- **THEN** removal is refused with "still has N task(s)"
