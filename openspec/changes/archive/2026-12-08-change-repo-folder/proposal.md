## Why

A repo registered from the wrong folder could only be fixed by removing it and registering it again (losing its
labels, account chain, prompts and scripts). The app could already move a repo's folder, but the Repos page offered
it only when the folder was missing.

## What Changes

- Every local repo's card on the Repos page gets a "Folder" field with a Browse button and "Change", next to Name,
  even when the current folder is fine. SSH repos show nothing new (their path is the same on every machine).
- Moving a repo that had a folder here: a display name that was still the old folder's name follows the new folder's
  name, and a base branch that isn't a commit in the new folder is detected again like a new repo's. Labels, account
  chain, committer, issue import, prompts and scripts are kept.

## Capabilities

### Modified Capabilities
- `repo-management`: new "Change a repo's folder from its card" (any local repo, name and base branch follow the new folder); "Set or move a repo's folder on this computer" also covers a wrong folder.

## Impact

- `packages/server`: services/repo-service.ts (`setPath`).
- `packages/web`: pages/repos-page.tsx (Folder field on the repo card).
