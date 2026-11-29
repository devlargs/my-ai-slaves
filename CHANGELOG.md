# Changelog

## Unreleased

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
