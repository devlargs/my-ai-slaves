# repo-skills Specification

## Purpose

Let the user invoke the repo's Claude Code skills and commands, and their own personal ones, by typing `/<name>` in a task or reply message, with a menu to find them, and make sure a local Claude run can load the personal ones.

## Requirements

### Requirement: The repo's skills and commands
The system SHALL list, read-only, the main repo's `.claude/skills/<dir>/SKILL.md` as `/<frontmatter name, else dir>` and its `.claude/commands/**/*.md` as `/<path with ":" between folders>` (e.g. `commands/a/b.md` → `/a:b`), each with its frontmatter description (else the file's first line) and argument hint. For a repo on an SSH host they SHALL be read on that host.

#### Scenario: Skill and nested command
- **WHEN** a repo has `.claude/skills/review/SKILL.md` and `.claude/commands/frontend/component.md`
- **THEN** the menu offers `/review` (skill) and `/frontend:component` (command)

#### Scenario: No .claude folder
- **WHEN** a repo has no `.claude` folder and the user has no personal skills
- **THEN** the menu says there are no skills and names `.claude/skills/` and `.claude/commands/`

### Requirement: Name clashes and hidden skills
A skill SHALL hide a command of the same name, and a skill or command whose frontmatter says `user-invocable: false` SHALL be left out. Names that are not valid skill names (start with a letter or digit; letters, digits, `_ . : -`; no spaces) SHALL be left out.

#### Scenario: Skill and command named alike
- **WHEN** a repo has both a skill and a command named `deploy`
- **THEN** only the skill `/deploy` is listed

#### Scenario: Not user-invocable
- **WHEN** a SKILL.md has `user-invocable: false`
- **THEN** it is not listed

### Requirement: Personal skills, commands and plugins
The system SHALL also list what the user installed for themselves in `~/.claude` of the computer that runs the task: personal skills (`skills/<dir>`, linked folders too), personal commands (`commands/<name>.md`) and, on this computer, the skills and commands of user-scope plugins not turned off in `settings.json`, as `/<plugin>:<name>` (plugins with neither left out). They SHALL be marked "personal" or "plugin <name>"; the repo's own SHALL win a name clash.

#### Scenario: Personal skill
- **WHEN** the user has `~/.claude/skills/hallmark/SKILL.md`
- **THEN** the menu lists `/hallmark` marked personal

#### Scenario: Plugin turned off
- **WHEN** a user-scope plugin is set to `false` in `~/.claude/settings.json` `enabledPlugins`
- **THEN** none of its skills or commands are listed

#### Scenario: Repo wins a clash
- **WHEN** the repo and `~/.claude` both have a skill `review`
- **THEN** the listed `/review` is the repo's, not marked personal

#### Scenario: Remote repo
- **WHEN** the repo is on SSH host `devbox`
- **THEN** the personal skills and commands listed are those in `~/.claude` on `devbox`

### Requirement: The / menu
Typing `/` at the start of the message or after whitespace, in the composer's or the reply box's message, SHALL open a menu of the skills, refreshed each time it opens; the Skills button SHALL type `/` at the caret (with a space before it when needed) to open it. The menu SHALL filter as the user types: names starting with the text first, then names with a part (after `:`, `-`, `_`, `.`) starting with it, then names and descriptions containing it, ignoring case.

#### Scenario: Filtering
- **WHEN** the user types `/rev` with skills `review`, `pr-review` and `deploy` (described "review the release")
- **THEN** the menu lists `review`, then `pr-review`, then `deploy`

#### Scenario: Slash inside a word
- **WHEN** the user types `src/re`
- **THEN** no menu opens

#### Scenario: Skills button
- **WHEN** the user clicks Skills with the caret after "fix"
- **THEN** " /" is typed at the caret and the menu opens

### Requirement: Menu keyboard
While the menu is open, the arrow keys SHALL move the selection (wrapping), Enter or Tab SHALL pick the selected entry, and Esc SHALL close the menu without sending; the message box SHALL keep the focus throughout.

#### Scenario: Pick with Enter
- **WHEN** the menu is open with `/review` selected and the user presses Enter
- **THEN** the skill is picked and the message is not sent

#### Scenario: Esc
- **WHEN** the user presses Esc while the menu is open
- **THEN** the menu closes and stays closed for that `/`

### Requirement: Picking only completes the name
Picking an entry SHALL only replace the typed `/<partial>` with `/<name> ` where it was typed. The system SHALL NOT add any other text to the message or the prompt for a skill; Claude Code expands a `/<name>` found anywhere in the prompt (see prompt-assembly for the text sent).

#### Scenario: Pick a skill
- **WHEN** the user types "please /rev" and picks `review`
- **THEN** the message reads "please /review " and nothing else is added

#### Scenario: Prompt unchanged
- **WHEN** a task whose message contains `/review` runs
- **THEN** the prompt sent is exactly what prompt-assembly builds from that message, with no skill text added

### Requirement: Skills the message invokes are recorded
The system SHALL store on a task, and on each reply, the names of the skills the message really contains as `/<name>` words (at the start or after whitespace, ending at whitespace or the end; each once, in order), and SHALL record them in the task's activity when it is queued, replied to and started. A `/<name>` that is part of a path or a longer word SHALL NOT count.

#### Scenario: Path is not a skill
- **WHEN** a message contains `src/review/index.ts` and the repo has a skill `review`
- **THEN** no skill is recorded

#### Scenario: Picked then deleted
- **WHEN** the user picks `/review` and then deletes it from the message before sending
- **THEN** the task records no skills

### Requirement: Skill names come from the page
The page SHALL send the names of the skills it listed and the server SHALL keep those the message contains as `/<name>` words; the server SHALL NOT check them against the repo's list itself, so a name sent through the API that the message contains is recorded even if the repo has no such skill.

#### Scenario: Name sent through the API
- **WHEN** `POST /api/tasks` sends message "/deploy now" with skills `deploy` and the repo has no such skill
- **THEN** the task records `deploy`

### Requirement: Skill indicators
The message box SHALL highlight each `/<name>` that invokes a listed skill, and the Skills button SHALL show how many the message uses. A queued task SHALL show a skill mark on its row, its "received" line SHALL show "skill: /name", the live output's "you said" bubble SHALL show the skills, and Claude's `Skill` tool call SHALL be highlighted in the live output as the `/<name>` (with arguments) it ran.

#### Scenario: Queue row mark
- **WHEN** a task with message "/review the diff" is queued
- **THEN** its queue row shows a mark listing `/review`

#### Scenario: Skill tool call
- **WHEN** Claude calls its `Skill` tool with skill `review-pr` and args `12`
- **THEN** the live output shows the call highlighted as `/review-pr 12`

### Requirement: Local Claude runs load personal skills
Every local Claude Code run SHALL get one more `--add-dir` to `<tmp>/my-ai-slaves-personal-skills/<id>`, whose `.claude/skills/` holds links (junctions on Windows) to the user's personal skill folders plus a copied skill folder per personal command (a skill of the same name wins), and a `--plugin-dir` per listed plugin the account has not installed itself. With nothing personal, no such `--add-dir` SHALL be passed. Remote accounts SHALL get neither.

#### Scenario: Local run with a personal skill
- **WHEN** a local Claude account runs a task and the user has a personal skill `hallmark`
- **THEN** the CLI gets `--add-dir <tmp>/my-ai-slaves-personal-skills/<id>` whose `.claude/skills/hallmark` links to `~/.claude/skills/hallmark`

#### Scenario: Plugin the account already has
- **WHEN** the account's own config folder already lists a plugin as installed
- **THEN** no `--plugin-dir` is passed for it

#### Scenario: Remote account
- **WHEN** a remote Claude account runs a task
- **THEN** no personal `--add-dir` or `--plugin-dir` is passed

### Requirement: The personal-skills folder never deletes the user's files
When bringing that folder up to date on each run, the system SHALL delete only links it made that no longer match a skill and command folders it made itself; it SHALL NOT change or delete the user's skill folders, commands or any folder it did not make.

#### Scenario: Skill removed
- **WHEN** the user deletes a personal skill and a later run starts
- **THEN** only the link to it is removed from the folder, and the user's other files are untouched

#### Scenario: Foreign folder
- **WHEN** a real folder the app did not make sits in the folder's `.claude/skills/` with a command's name
- **THEN** it is left alone

### Requirement: Listing limits
The system SHALL read at most 300 skill and command files per listing (the repo's, and separately the personal ones on an SSH host), look at most 4 folders deep in a `commands` folder (personal commands only at its top level), list at most 200 personal skills and 200 personal commands, read only the first 8 KB of each file, cut a description at 300 characters and an argument hint at 120.

#### Scenario: Long description
- **WHEN** a SKILL.md's description is 500 characters long
- **THEN** the menu shows its first 300 characters

#### Scenario: Deep command
- **WHEN** a repo has `.claude/commands/a/b/c/d/e/f.md`
- **THEN** it is not listed

### Requirement: Skills for a task with no repository
For a task with no repository the composer's `/` menu SHALL list the skills and commands found in the scratch folder no-repository tasks run in (see `no-repo-tasks`), normally none, plus the user's personal skills, commands and plugins on this computer, through `GET /api/repos/_none/skills`.

#### Scenario: No repository picked
- **WHEN** the user picks "No repository" and types `/` in the message
- **THEN** the menu lists the user's personal skills on this computer and no repo skills

### Requirement: Personal Claude home override
`SLAVES_CLAUDE_HOME` SHALL replace `~/.claude` as the personal Claude folder for listing and loading personal skills, commands and plugins, and the personal-skills folder for a different home SHALL be a different folder.

#### Scenario: Test home
- **WHEN** the server runs with `SLAVES_CLAUDE_HOME` pointing at an empty folder
- **THEN** no personal skills are listed and no personal `--add-dir` is passed

### Requirement: Cursor ignores skills
Skills SHALL have no effect on Cursor Agent runs: no option is added for them, and the menu SHALL say Cursor ignores them.

#### Scenario: Cursor task with a skill
- **WHEN** a task with `/review` in its message runs on a Cursor account
- **THEN** the message is sent as written and no skill option is passed

### Requirement: Antigravity ignores skills
Skills SHALL have no effect on Antigravity runs: no option is added for them, and the menu SHALL say Gemini ignores them, as for Cursor.

#### Scenario: Gemini task with a skill
- **WHEN** a task with `/review` in its message runs on a Gemini account
- **THEN** the message is sent as written and no skill option is passed
