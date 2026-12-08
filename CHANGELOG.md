# Changelog

## Unreleased

- **Message boxes in short windows**: on the Queue page the composer and a task's reply box always stay on screen,
  however short the window (macOS and Windows). The task list gives up its height first and the composer scrolls
  inside itself; on wide windows the task's title, tabs and message scroll above a reply box that never shrinks.
  Under 640 px tall both boxes start smaller.

- **Update signing keys**: the release's `sign` job kept failing because the `UPDATE_SIGNING_KEY` secret
  held a different key from the one pinned in the app. `packages/desktop/src/updater/signature.ts` now pins
  a list (`UPDATE_SIGNING_PUBLIC_KEYS`): the original key, which every installed copy trusts, and the key
  pinned for a while in between. An update signed with either verifies, and `scripts/sign-update.mjs`
  signs with any pinned key, logs which one, and on a mismatch prints the secret's public half (never the
  private key). Copies installed before this release trust only the original key: if the secret holds the
  other one, they need this release installed by hand once.

- **CI failure issues** (`.github/workflows/ci-failure-issues.yml`): a failed or timed-out Checks or Release
  run on `main` opens a `ci-failure` issue with the run, commit, failed jobs and steps and the last 80 log
  lines of each; later failures comment on it, and the next passing run closes it. Release runs that
  Release starts itself (GitHub sends no `workflow_run` event for them) report themselves through a last
  `report` job, so they open and close issues too. See docs/ci.md.

- **One active machine at a time** ("Take over here"): signed in on more than one computer, only one is
  active. The one you sign in on takes over and the others lock behind a full-screen "My AI Slaves is
  active on your PC" overlay with **Take over here**. The lock is enforced by the server: changes get
  423 Locked, no queued task, reply or fallback starts, GitHub issue polling stops, and running tasks
  finish (watch them read-only). Machines are named by kind and hostname ("Largs-MacBook-Pro (Mac)"); the
  Cloud sync card shows which one is active, and the desktop app shows one silent notification when it
  gets locked in the background. One lease document (`presence/active`) taken in a Firestore transaction,
  watched through the existing listener: no heartbeat, no polling. Signed out, nothing ever locks.

- **Cloud sync is optional, for real**: signed out (or with no Firebase config) the app is exactly the one
  you had before sync. The Firebase SDK is only loaded when you sign in or a saved login is restored; a
  data folder from an earlier release starts without any file being rewritten or added (no `cloud.json`
  until you use sync); a repo whose folder is gone shows unreachable again, as before, and "path not set"
  only appears while signed in. What sync needs to remember (repos without a path here, a blocked second
  Cursor account) moved out of `repos.json` / `accounts.json` into `cloud.json`, so an older build
  reading or rewriting those files loses nothing. Signing out deletes `cloud-session.json` and keeps all
  local data. After an error, sync retries with backoff while signed in and a window is active.

- **Cloud sync** (Settings → Cloud sync): sign in with Firebase (email + password, your own project on the
  free Spark plan) on each computer and your subscription accounts (metadata only, never logins),
  committers, General and Security settings, prompts, repo prompts, repos and label colours follow you
  between macOS and Windows. Repo paths and CLI commands are kept per computer; a repo without a folder
  here is marked "path not set" (its tasks wait) until you set it on the Repos page. The local server does
  all Firebase traffic; the page never contacts Firebase. Setup: docs/cloud-sync.md, rules: firestore.rules.
