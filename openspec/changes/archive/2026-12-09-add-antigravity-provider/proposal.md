# Proposal

## Why

Google AI Pro ("Gemini Pro") subscribers can't use their plan in the app: only Claude Code and Cursor Agent run tasks.
Since June 18, 2026 Google serves Google One plans (Google AI Pro included) through the **Antigravity CLI (`agy`)**,
which replaced the Gemini CLI for them. Adding it as a third CLI lets a Gemini subscription take tasks, sit in account
chains and fallbacks, and show its token usage and remaining quota like a Claude subscription does.

## What Changes

- New provider **Antigravity** (`antigravity`, shown as "Gemini (Antigravity)"), default command `agy`, local or on an
  SSH host. One local account per computer: the CLI keeps its Google login in the system keyring under a fixed name.
- Runs: `agy --input-format stream-json --output-format stream-json` with the prompt sent on standard input as one
  stream-json user message; `--mode plan` for Ask and Plan, else the Settings permission mode (`--mode auto`,
  `--mode accept-edits` or `--dangerously-skip-permissions`); Settings `--model`; `--conversation <id>` for replies;
  `--add-dir` per extra folder. The live output, session id and outcome come from its stream-json events.
- Token usage: each run's input, output (thinking included) and cache-read tokens are recorded, so Gemini appears on
  Statistics with real counts.
- Quota: after each run and on each status check the app runs `agy usage --json` and shows the 5-hour and weekly
  windows it reports as the account's "Current session" / "This week" bars; a limit's reset time comes from them.
- Login from the app: `agy` runs in the hidden terminal, its "Google OAuth" choice is picked, the sign-in link is shown,
  and the login finishes once `agy usage --json` succeeds. Status checks use the same command.
- Limit and logged-out detection from the run's error, with overridable limit patterns.
- Safety: a deny rule `command(git worktree)` is merged into the CLI's settings file
  (`~/.gemini/antigravity-cli/settings.json`), keeping every other key. The CLI has no commit-attribution setting.
- Deleting the local Antigravity account does not log the CLI out (it has no non-interactive logout); the confirmation
  says how to sign out.
- `GEMINI_API_KEY` and `GOOGLE_API_KEY` are removed from every child process's environment.
- Settings gets a "Gemini (Antigravity)" group (command, model, permission mode); its settings and accounts sync.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `subscriptions`: provider list, one local Antigravity account, limit and logged-out detection, deleting.
- `task-run`: Antigravity arguments, prompt on stdin.
- `task-modes`: Antigravity ignores the task's model and effort.
- `cli-login`: Antigravity login and status checks.
- `usage-stats`: Antigravity tokens and quota bars.
- `settings`: Gemini (Antigravity) group.
- `security`: scrubbed keys, the settings file it merges into, attribution.
- `repo-safety`: Antigravity cannot make worktrees.
- `repo-skills`: Antigravity ignores skills.
- `remote-repos`: remote Antigravity accounts.
- `cloud-sync`: Antigravity settings sync; a second local Antigravity account is kept blocked.

## Impact

- `packages/shared` (provider id, settings, platform binaries), `packages/server` (new `providers/antigravity/`,
  account and login services, platform layout, cloud sync, child env), `packages/web` (Settings, composer, Statistics,
  repos page, labels), test fixtures (`fake-agy`).
- Older builds can't load an accounts file that holds an Antigravity account (unknown provider); every computer
  sharing a data folder needs this build before one adds a Gemini account.
- `agy usage --json`'s field names and the login menu keys aren't documented: the quota bars read the windows
  tolerantly and show nothing when they can't be read.
