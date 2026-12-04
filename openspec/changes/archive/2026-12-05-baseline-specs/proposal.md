# Proposal

## Why

The app's behaviour is recorded only in CLAUDE.md, which mixes repo working instructions with feature rules, and in the code
itself. CLAUDE.md is loaded into every agent session and grows with every request, and nothing names which behaviours are
deliberate and must not regress. Moving every feature into OpenSpec specs gives each behaviour one place to live, lets
future requests be written as deltas against it, and lets CLAUDE.md go back to describing how to work in the repo.

## What Changes

- Record the existing behaviour of every feature in the app as OpenSpec capabilities (requirements + scenarios), written
  from the code, the tests and CLAUDE.md. **No application code changes**: the specs describe what the app does today.
- Include the macOS installer and the release / in-app update path. The marketing site (`packages/landing`) is out of
  scope.
- Rewrite CLAUDE.md to cover only how to work in the repo: commands, layout, coding conventions (platform, security,
  performance rules for the code), commits, working with the user, and the OpenSpec workflow. Every feature rule it holds
  today moves into a spec first; a rule is removed from CLAUDE.md only once a requirement covers it.
- Adopt the OpenSpec flow for every request that adds or changes behaviour: propose a change, implement it, archive it
  (specs updated), then one commit pushed to main. A bug fix that changes no requirement commits code only.

## Capabilities

### New Capabilities

Queue and runs
- `task-queue`: composing and queueing tasks, drafts, order and drag-reorder, status grouping, search, status chips,
  edit-as-draft.
- `task-run`: scheduling and running a task (run plan, one repo per running task, live output, prompt timers, the working
  reason row, pulse, cancel, interrupted runs).
- `task-modes`: Ask / Plan / Auto, model and effort per task.
- `no-repo-tasks`: Ask-only tasks with no repository, run in a scratch folder on a picked local subscription.
- `prompt-assembly`: the exact text sent to a CLI (layer order, "Other repositories:" / "Attached files:", no hidden text,
  replies send only the reply, every run logged with its prompt).
- `task-review`: the diff since the task started, Mark finished, Discard, replies to a task.
- `task-history`: paged, server-searched history; read-only Live / Diff / History tabs; reply from history; Back to queue.
- `cross-repo-tasks`: tasks with extra repos (`--add-dir`, the other repos' prompts).

Repos
- `repo-management`: adding repos, display name, labels, paths, reachability checks, hidden state.
- `repo-safety`: the app never creates branches or worktrees and runs only read-only git on a task; disallowed CLI tools.
- `commit-graph`: the commit graph view (layout, columns, date groups, sidebar, commit details, avatars / initials, stashes
  drawn in the graph, pull requests group).
- `commit-graph-actions`: the actions that change a repo only on a click (toolbar, WIP panel, right-click menu, merge
  conflicts, double-click checkout, stash actions, toasts), refused while a task runs there.
- `repo-scripts`: running a repo's package.json scripts locally or over SSH, their ports and output, the Running Scripts page.
- `repo-skills`: the `/` skill and command menu, personal skills and plugins passed to local runs.
- `github-issues`: issue polling, Check for issues, issue tasks, close on finish.

Prompts
- `repo-prompts`: each repo's prompt list and its default-ticked prompts.
- `prompt-library`: saved prompts, binding them to a message, their screenshots.

Accounts
- `subscriptions`: accounts, fallback chains, usage-limit detection and fallback, per-account usage limits, stale lock
  recovery, one Cursor account per Mac.
- `cli-login`: logging a CLI in from the app through a hidden pty.
- `usage-stats`: the Stats page (token usage per account and overall).

Data and sync
- `data-storage`: the `.data` folder (JsonStore, activity log, attachments, corrupt-file backup, keeping fields a newer
  build wrote).
- `shared-data-folder`: one data folder used by a Mac and a PC.
- `cloud-sync`: optional settings sync through Firebase (what syncs, per-machine paths, logins never sync, sign-in / out,
  first-sync choice, errors and backoff).
- `active-machine`: the active-machine lease, the server-enforced lock and Take over here.

Platform
- `remote-repos`: repos and accounts on SSH hosts, SSH host mapping.
- `desktop-app`: the Electron shell (data folder choice, bundled server, login-shell PATH, shutdown).
- `desktop-updater`: in-app updates from GitHub Releases (signature and checksum checks, chip choice, Rosetta replacement).
- `release`: what a push to main produces (checks, version bump, DMGs, Windows installer, signed release).
- `mac-installer`: the `install-mac.sh` installer.

Cross-cutting
- `visibility`: hidden repos and subscriptions are left out of every response and refused by every route.
- `security`: local-only binding, request origin guard, child process environment, Content-Security-Policy, no third-party
  requests from the browser, no AI attribution in commits.
- `settings`: the Settings page (General, committers, CLI commands, SSH hosts, Security, Desktop app).
- `ui-shell`: navigation and sidebar, narrow windows, idle cost and paused animations, notifications.

### Modified Capabilities

None: there are no specs yet.

## Impact

- New: `openspec/specs/<capability>/spec.md` for each capability above (after archive).
- Changed: `CLAUDE.md` (rewritten to working instructions plus the OpenSpec workflow); `openspec/config.yaml` may gain
  project context.
- No changes to application code, APIs, data files or tests.
