## Why

One data folder is shared by a Mac and a PC, but some repos only belong on one of them. A repo that came from the Mac
shows on the PC as "isn't on this PC yet" with its tasks waiting for a folder that will never exist there. Hiding it
in Settings → Security hides it on both computers.

## What Changes

- A repo can be hidden on one kind of computer only: "Hide on Mac" and "Hide on Windows". On a computer of that kind
  it counts as hidden (every visibility rule applies); on the other it is shown as before. Both can be set, and the
  existing everywhere checkbox is unchanged.
- Settings → Security lists, per repo, "Hide on Mac" and "Hide on Windows" toggles next to its checkbox.
- `PUT /api/visibility` takes an optional `platform` (`mac` or `windows`) for a repo; `GET /api/visibility` lists each
  repo's `hiddenOn`.
- The "isn't on this PC/Mac yet" overlay on the Repos page gets a "Hide on this PC/Mac" button.
- The platforms a repo is hidden on are shared by the data folder and synced by cloud sync.

## Capabilities

### Modified Capabilities
- `visibility`: new "Repo hidden on one kind of computer" and "Hide on this computer from the path notice"; the Security accordion and the visibility endpoint cover per-platform hiding.
- `cloud-sync`: repos also sync the platforms they are hidden on.

## Impact

- `packages/shared`: `Repo.hiddenOn` (optional, no default), `SetVisibilityRequest.platform`, `Visibility` repo rows.
- `packages/server`: services/visibility.ts (hidden here), repo-service.ts, routes.ts, index.ts, github-issues.ts,
  ssh-hosts.ts, cloud/cloud-sync.ts and cloud/docs.ts.
- `packages/web`: pages/settings-page.tsx (Security rows), pages/repos-page.tsx (path notice button), lib/api.
