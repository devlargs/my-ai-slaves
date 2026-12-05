## Why

The large folder icon on each repo tile in grid view adds nothing (every tile has the same one) and is easily
confused with the small commit graph button next to it.

## What Changes

- Repo tiles in grid view no longer show a folder icon. The repo's name moves into the tile's top row, beside the
  warning icon and the commit graph button.

## Capabilities

### New Capabilities

### Modified Capabilities
- `repo-management`: a repo tile no longer shows a folder icon.

## Impact

- `packages/web/src/pages/repos-page.tsx` (`RepoTile`).
