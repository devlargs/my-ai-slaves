# prompt-assembly Specification

## Purpose

Defines the exact text the app sends to a coding CLI for a task or a reply, so that what the agent receives is only what
the user wrote or picked, in a known order, and can be checked afterwards.

## Requirements

### Requirement: Layer order for a task's first run
The system SHALL build a task's prompt from these layers in this order: the global base prompt (Settings), the repo prompts ticked for the task (main repo first, then each other repo of a cross-repo task), the saved prompts bound to the message (library order), the task message, the "Other repositories:" list, then the "Attached files:" list.

#### Scenario: Every layer present
- **GIVEN** a global base prompt, a ticked repo prompt, a bound saved prompt, a message, another repo and an attached file
- **WHEN** the task runs
- **THEN** the CLI receives global base, repo prompt, saved prompt, message, "Other repositories:" list and "Attached files:" list in that order

#### Scenario: Only a message
- **GIVEN** blank base prompts, no ticked or bound prompts, no other repos and no files
- **WHEN** the task runs
- **THEN** the CLI receives exactly the message text and nothing else

### Requirement: Layers joined by one blank line
The system SHALL join the included layers with exactly one blank line ("\n\n") and SHALL pass each layer's text through byte for byte (no trimming, no headings).

#### Scenario: Global and repo prompt and message
- **WHEN** a task with global base "G", repo prompt "R" and message "M" runs
- **THEN** the CLI receives "G\n\nR\n\nM"

#### Scenario: Output length
- **WHEN** a prompt is assembled from included layers
- **THEN** its length equals the sum of the layers' lengths plus one separator between each pair

### Requirement: Empty layers skipped
The system SHALL skip a layer that is empty or only whitespace entirely, leaving no extra separator, and SHALL skip a blank prompt inside the repo or saved prompt layer.

#### Scenario: Blank repo prompt layer
- **GIVEN** a global base prompt "G", no ticked repo prompts and message "M"
- **WHEN** the task runs
- **THEN** the CLI receives "G\n\nM"

#### Scenario: Whitespace-only global base
- **GIVEN** a global base prompt that is only spaces and newlines
- **WHEN** the task runs
- **THEN** the global layer is left out of the prompt

### Requirement: Several prompts in one layer
The system SHALL send each ticked repo prompt and each bound saved prompt as written, in the repo's list order and library order respectively, separated by one blank line.

#### Scenario: Two ticked repo prompts
- **GIVEN** repo prompts "A" and "B" ticked, in list order A then B
- **WHEN** the task runs
- **THEN** the repo layer is "A\n\nB" and unticked prompts of the repo are not sent

### Requirement: Default repo prompts when none are given
The system SHALL use the repo's default prompts as the ticked set for a task created without a list of repo prompt ids (API, scripts, or a task from before repos had several prompts), for the main repo and for each other repo of a cross-repo task given no list of its own. A repo prompt id that is not in the repo's list SHALL be refused with 400, and so SHALL a saved prompt id that is not in the library. This is the one home of these rules.

#### Scenario: Task created through the API without a list of repo prompts
- **GIVEN** a repo whose list has one default prompt and one non-default prompt
- **WHEN** a task is created without a list of repo prompts and runs
- **THEN** only the default prompt is sent

#### Scenario: Explicit empty list
- **WHEN** a task is created with an empty list of repo prompts
- **THEN** no repo prompt is sent

#### Scenario: Unknown prompt id
- **WHEN** a task is created ticking a repo prompt id the repo does not have
- **THEN** the request is refused with 400

### Requirement: Prompts read at run time
The system SHALL read the global base prompt, repo prompts and bound saved prompts at the moment a run starts, so edits made after queueing apply to the next run. This is the one home of this rule for both prompt lists (`repo-prompts`, `prompt-library`).

#### Scenario: Saved prompt edited after queueing
- **GIVEN** a queued task bound to a saved prompt
- **WHEN** the saved prompt's text is changed before the task runs
- **THEN** the run sends the new text

### Requirement: Deleted prompts are never sent
The system SHALL leave out a ticked repo prompt or bound saved prompt that no longer exists, and SHALL log a warning naming it in the task's activity. This is the one home of this rule for both prompt lists.

#### Scenario: Bound prompt deleted before the run
- **WHEN** a task's bound saved prompt is deleted before it runs
- **THEN** the run sends the rest of the prompt without it
- **AND** a warning "Saved prompt(s) no longer in the library, not sent: ..." is logged

#### Scenario: Ticked repo prompt deleted before the run
- **WHEN** a task ticked repo prompt `backend` and it is deleted before the task runs
- **THEN** the run sends the other ticked prompts only
- **AND** a warning "Repo prompt(s) no longer in <repo>'s list, not sent: backend" is logged

#### Scenario: Only content deleted
- **GIVEN** a task whose only content was a bound saved prompt
- **WHEN** that prompt is deleted before the run
- **THEN** the task fails instead of being retried

### Requirement: Other repositories list
The system SHALL add the visible layer "Other repositories:" followed by one "- <name>: <path>" line per other repo, only when a task has other repos, placed after the message and before attached files. This is the one home of the list's format; `cross-repo-tasks` refers to it.

#### Scenario: Cross-repo task
- **GIVEN** a task on repo "main" with other repo "other-repo" at /x/other-repo
- **WHEN** it runs
- **THEN** the prompt ends with "Other repositories:\n- other-repo: /x/other-repo" (before any attached files list)

### Requirement: Attached files list
The system SHALL add the visible layer "Attached files:" followed by one "- <path>" line per file, only when the run has files, listing the ticked repo prompts' files first, then the bound saved prompts' files (in prompt order), then the message's own files, each file once.

#### Scenario: Prompt screenshot and pasted file
- **GIVEN** a ticked repo prompt with a screenshot and a message with a pasted file
- **WHEN** the task runs
- **THEN** the "Attached files:" list names the prompt's screenshot first, then the pasted file

#### Scenario: Shared file listed once
- **WHEN** two prompts carry the same file
- **THEN** that file's path appears once in the list

#### Scenario: Files on a remote repo
- **WHEN** the run's repo is on an SSH host
- **THEN** the listed paths are where the files were copied on that host (as defined in `remote-repos`)

### Requirement: No hidden text
The system SHALL NOT add any text to a prompt other than the user's layers and the two path lists: no system, role, wrapper, heading or instruction text, including none for skills, modes, worktrees or other repos.

#### Scenario: Assembled prompt inspected
- **WHEN** any task or reply runs
- **THEN** every character of the prompt comes from a layer the user wrote or picked, the "Other repositories:" list or the "Attached files:" list

#### Scenario: Ask or Plan mode
- **WHEN** a task runs in Ask or Plan mode
- **THEN** the prompt is the same as it would be in Auto; the mode is applied through CLI flags only

### Requirement: Skill references sent as typed
The system SHALL send a `/<name>` skill or command reference exactly where the user typed it in the message and SHALL NOT add or move text for it.

#### Scenario: Message with a skill
- **WHEN** a task's message is "/review check the login"
- **THEN** the message layer is "/review check the login" unchanged

### Requirement: Empty message refused
The system SHALL refuse a task with nothing to send (no non-blank message, no attached file and no non-blank bound saved prompt) with 400 "The task message is empty. Type a message, attach a file or bind a saved prompt.". This and Empty reply refused are the one home of the empty-message rule; other capabilities refer to them.

#### Scenario: Blank message, no files
- **WHEN** a task is created with a whitespace-only message and nothing attached or bound
- **THEN** the request is refused with 400

#### Scenario: Prompt-only or file-only task
- **WHEN** a task is created with no message but a non-blank bound saved prompt or an attached file
- **THEN** it is accepted and the prompt or file list is what is sent

#### Scenario: Blank bound prompt only
- **WHEN** a task's only content is a bound saved prompt whose text is blank
- **THEN** the request is refused with 400

### Requirement: Empty reply refused
A reply SHALL need a non-blank text or an attached file: a reply with neither SHALL be refused with 400 "The reply is empty. Type a message or attach a file." even when it binds a saved prompt, and the reply box's Send SHALL stay disabled until it has text or a file.

#### Scenario: Reply with only a bound prompt
- **WHEN** a reply has no text and no file but binds a saved prompt
- **THEN** the request is refused with 400 "The reply is empty. Type a message or attach a file."

### Requirement: Replies send only the reply
The system SHALL send a reply that resumes a session as only the reply's bound saved prompts, the reply text and the reply's own "Attached files:" list, joined by a blank line, with no global base prompt, repo prompts or other-repos list.

#### Scenario: Reply to a reviewed task
- **GIVEN** a task whose first run received base and repo prompts
- **WHEN** the user replies "also fix the test"
- **THEN** the CLI resumes the session and receives exactly "also fix the test"

#### Scenario: Reply with only files
- **WHEN** a reply has no text and one attached file
- **THEN** the CLI receives only the "Attached files:" list

#### Scenario: Earlier files stay readable
- **WHEN** a reply runs
- **THEN** the folders of files from the task's earlier messages and prompts are still passed to the CLI as readable directories, without being listed in the reply's text

### Requirement: Every started run logged with its prompt
The system SHALL record a started entry in the task's activity for every run it starts, carrying the full assembled prompt, whether it is a first run or a reply, which layers were included, the ticked repo prompts (with their repo), the bound saved prompts, the skills invoked, the working folder, the other repos and the checkout ref and commit.

#### Scenario: Run starts
- **WHEN** a task's run starts
- **THEN** its activity records the run's start with a prompt equal to the exact text piped to the CLI

#### Scenario: Reply run
- **WHEN** a reply's run starts
- **THEN** its start is logged as a reply run with the reply's exact text

### Requirement: What the CLI received line
The system SHALL show in the task view, from the latest first run's logged start, "<account> received:" with a mark for the global base prompt, the repo prompts by name (prefixed with their repo for other repos, or "repo prompts (none ticked)"), saved prompts by name, "your message", skills, "other repos' paths" and "attached files" when included, and a "View exact text" toggle showing the prompt.

#### Scenario: Task that ran with defaults
- **WHEN** a task that received the global base prompt and repo prompt "Repo rules" is opened
- **THEN** the line reads "<account> received: ✓ global base prompt ✓ repo: Repo rules ✓ your message"

#### Scenario: Blank layer
- **WHEN** the global base prompt was blank for the run
- **THEN** it is shown unticked with "(blank)"

#### Scenario: Task with replies
- **WHEN** the task has had replies since its first run
- **THEN** the line says "(first run)" and notes that the replies continued the same session

#### Scenario: Task not run yet
- **WHEN** a task that has not run is opened
- **THEN** the view says it has not run yet and points to "Preview prompt" in the composer

### Requirement: Prompt preview
The system SHALL show, through the composer's "Preview prompt" toggle (`POST /api/prompt/preview`), exactly the text a new task would send with the current repo, ticked prompts, bound prompts, other repos, files and message, using the same rules as a run. The composer SHALL ask for a preview only once the message has text or a file is attached; until then the panel stays empty, even when a bound prompt alone would make a valid task. This is the one home of the preview rule.

#### Scenario: Preview matches the run
- **WHEN** the user previews a prompt and then queues the task unchanged
- **THEN** the run's logged prompt equals the previewed text

#### Scenario: No text and no file
- **WHEN** the composer has no text and no file, with or without a bound saved prompt
- **THEN** the preview is empty

#### Scenario: Preview through the API with a bound prompt only
- **WHEN** `POST /api/prompt/preview` is called with no message and one bound saved prompt
- **THEN** it answers with the assembled prompt, which includes that prompt's text

### Requirement: Command-line prompt preview
The system SHALL provide `npm run prompt:preview -- [--repo <id>] "<message>"`, which prints each layer as included or skipped and the exact prompt a task with the repo's default prompts would send, using the data folder's base prompt.

#### Scenario: Preview with a repo
- **WHEN** the user runs the preview script with --repo and a message
- **THEN** it prints the layers, the prompt, its exact JSON string and its length
