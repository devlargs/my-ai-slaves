# Changelog

## Unreleased

- **Cloud sync** (Settings → Cloud sync): sign in with Firebase (email + password, your own project on the
  free Spark plan) on each computer and your subscription accounts (metadata only, never logins),
  committers, General and Security settings, prompts, repo prompts, repos and label colours follow you
  between macOS and Windows. Repo paths and CLI commands are kept per computer; a repo without a folder
  here is marked "path not set" (its tasks wait) until you set it on the Repos page. The local server does
  all Firebase traffic; the page never contacts Firebase. Setup: docs/cloud-sync.md, rules: firestore.rules.
