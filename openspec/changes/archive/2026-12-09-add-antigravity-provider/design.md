# Design

## Context

The Antigravity CLI (`agy`) replaced the Gemini CLI for Google One plans (Google AI Pro) on June 18, 2026. Its documented
surface (antigravity.google/docs/cli): headless stream-json output (`init`, `step_update`, `result` events keyed by
`event`), stream-json input on stdin, `--model`, `--mode accept-edits|auto|plan`, `--dangerously-skip-permissions`,
`--conversation <id>`, `--add-dir`, `agy usage --json`, `permissions.deny` rules in `~/.gemini/antigravity-cli/settings.json`.
No login/logout subcommands, no config-home variable (login in the OS keyring), no attribution setting.

## Decisions

- **Provider id `antigravity`**, label "Gemini (Antigravity)". The CLI's name in Google's docs, and the label says what
  the user subscribes to.
- **Prompt on stdin via `--input-format stream-json`.** `-p` takes the prompt as an argument (Windows' 32K cap, process
  list); the stream-json input is the documented stdin route. Since the docs don't say the CLI exits at stdin EOF, the
  run is stopped five seconds after its `result` event if it's still going (a parser `settled` flag read by
  `runProcess`), and the result decides the outcome.
- **Settings are optional with no default** (`providers.antigravity?`, `binaries.antigravity?`): older files load
  unchanged; `antigravitySettings()` fills defaults in memory.
- **Login** spawns `agy` in the pty; when the screen shows "Google OAuth" (once), Enter is sent; the status is polled every
  3 s from the start (the TUI never exits by itself). An adapter-level `login` profile (`autoAnswers`, `pollStatus`,
  `acceptsCode`) keeps LoginService provider-neutral.
- **Logout**: `logoutCommand` may return null; deleting a Gemini account then only removes the folder.
- **Quota bars**: `agy usage --json` has no documented field names; a tolerant reader walks the JSON for objects with a
  reset time and a remaining/used amount, classifies each as five-hour or weekly by its text, and keeps the most-used of
  each. Unknown output gives no bars. It runs after each run (emitting the existing `usage-limits` stream event) and in
  `checkAuth` (recorded by AccountService).
- **Worktree deny** is merged into the CLI's global settings file before local runs; `SLAVES_AGY_HOME` points tests at
  a scratch folder.

## Risks

- Login menu key, usage JSON shape and stdin EOF behaviour are unverified against a real `agy`; each degrades safely
  (manual sign-in still finishes by polling; no bars; the post-result stop).
