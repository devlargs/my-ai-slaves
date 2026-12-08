# Proposal

## Why

The data folder can grow large without the user noticing: attachments, task activity and, above all, the CLI login
folders (which hold each CLI's own session history). When the folder lives in a cloud drive such as Google Drive,
every byte is also uploaded and kept in the user's cloud storage. Settings shows the folder's path but not its size.

## What Changes

- The Settings → Desktop app card shows, under the data folder path, how much the folder uses (for example
  "Uses 1.2 GB · 4,812 files") and the biggest items at its top level with their sizes.
- When the folder is inside a cloud drive (Google Drive, iCloud Drive, OneDrive, Dropbox, Box), the card says so,
  since the whole folder is synced there.
- The size is measured when the card opens and again on a Refresh button; nothing is measured in the background.
- The server measures it (file sizes only: nothing in the folder is opened or read, CLI logins included) and
  answers it on a new read-only endpoint.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-app`: the Desktop app card on Settings shows the data folder's size.

## Impact

- `packages/server`: a size walk in `src/storage`, one GET route. `packages/shared`: the response type.
- `packages/web`: the Desktop app card. No data file changes.
